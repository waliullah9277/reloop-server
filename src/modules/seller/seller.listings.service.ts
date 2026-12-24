import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";
import { optimizeImage } from "../../utils/image-optimizer.js";
import { uploadImageToImgBB } from "../../config/imgbb.js";

export type ListingCondition = "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";

export type CreateListingInput = {
  title: string;
  description: string;
  categoryId: string;
  price: number;
  condition: ListingCondition;
  location: string;
  imageBuffers: Buffer[];
};

const ALLOWED_CONDITIONS: ListingCondition[] = [
  "NEW",
  "LIKE_NEW",
  "GOOD",
  "FAIR",
];

// Generate a readable, unique slug for every listing.
function generateListingSlug(title: string, id: ObjectId): string {
  const baseSlug = title
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${baseSlug || "listing"}-${id.toString()}`;
}

async function uploadListingImages(imageBuffers: Buffer[]) {
  const uploadedImages = await Promise.all(
    imageBuffers.map(async (imageBuffer, index) => {
      const optimizedImage = await optimizeImage(imageBuffer, {
        width: 1200,
        height: 1200,
        quality: 78,
      });

      const uploadedImage = await uploadImageToImgBB(
        optimizedImage,
        `reloop-listing-${Date.now()}-${index + 1}.webp`,
      );

      return {
        id: uploadedImage.id,
        url: uploadedImage.url,
        displayUrl: uploadedImage.displayUrl,
        deleteUrl: uploadedImage.deleteUrl,
      };
    }),
  );

  return uploadedImages;
}

export async function createSellerListing(
  sellerId: string,
  input: CreateListingInput,
) {
  const db = getDB();

  const title = input.title.trim();
  const description = input.description.trim();
  const location = input.location.trim();

  if (!title || !description || !location) {
    throw new Error("Title, description and location are required");
  }

  if (!ObjectId.isValid(input.categoryId)) {
    throw new Error("Invalid category ID");
  }

  if (!Number.isFinite(input.price) || input.price <= 0) {
    throw new Error("Price must be greater than zero");
  }

  if (!ALLOWED_CONDITIONS.includes(input.condition)) {
    throw new Error("Invalid listing condition");
  }

  if (
    !Array.isArray(input.imageBuffers) ||
    input.imageBuffers.length < 1 ||
    input.imageBuffers.length > 5
  ) {
    throw new Error("Please upload between 1 and 5 images");
  }

  const category = await db.collection(COLLECTIONS.CATEGORIES).findOne({
    _id: new ObjectId(input.categoryId),
    isActive: true,
  });

  if (!category) {
    throw new Error("Selected category is not available");
  }

  const seller = await db.collection(COLLECTIONS.USERS).findOne({
    $or: [
      { id: sellerId },
      ...(ObjectId.isValid(sellerId) ? [{ _id: new ObjectId(sellerId) }] : []),
    ],
    role: "SELLER",
    sellerStatus: "APPROVED",
    isBanned: { $ne: true },
  });

  if (!seller) {
    throw new Error("Approved seller account not found");
  }

  const images = await uploadListingImages(input.imageBuffers);

  const now = new Date();

  // Generate a unique MongoDB ObjectId first.
  const listingId = new ObjectId();

  // Every listing gets a unique slug, even if titles are identical.
  const slug = generateListingSlug(title, listingId);

  const listing = {
    title,
    slug,
    description,
    categoryId: input.categoryId,
    categoryName: category.name,
    price: input.price,
    currency: "BDT",
    condition: input.condition,
    location,
    images,
    sellerId,
    status: "PENDING",
    rejectionReason: "",
    views: 0,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection(COLLECTIONS.LISTINGS).insertOne({
    _id: listingId,
    ...listing,
  });

  return {
    id: listingId.toString(),
    ...listing,
    images: images.map((image) => ({
      id: image.id,
      url: image.url,
      displayUrl: image.displayUrl,
    })),
  };
}

export async function getSellerListings(
  sellerId: string,
  page = 1,
  limit = 10,
) {
  const db = getDB();

  const safePage = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const skip = (safePage - 1) * safeLimit;

  const query = { sellerId };

  const [listings, total] = await Promise.all([
    db
      .collection(COLLECTIONS.LISTINGS)
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .toArray(),

    db.collection(COLLECTIONS.LISTINGS).countDocuments(query),
  ]);

  const safeListings = listings.map((listing) => ({
    id: listing._id.toString(),
    title: listing.title,
    slug: listing.slug || "",
    description: listing.description,
    categoryId: listing.categoryId,
    categoryName: listing.categoryName,
    price: listing.price,
    currency: listing.currency || "BDT",
    condition: listing.condition,
    location: listing.location,
    images: (listing.images || []).map((image: any) => ({
      id: image.id,
      url: image.url,
      displayUrl: image.displayUrl,
    })),
    status: listing.availability === "SOLD" ? "SOLD" : listing.status,
    rejectionReason: listing.rejectionReason || "",
    views: listing.views || 0,
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
  }));

  return {
    listings: safeListings,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

export type UpdateSellerListingInput = {
  title: string;
  description: string;
  categoryId: string;
  price: number;
  condition: ListingCondition;
  location: string;
  keepImageIds: string[];
  imageBuffers?: Buffer[];
};

export async function updateSellerListing(
  sellerId: string,
  listingId: string,
  input: UpdateSellerListingInput,
) {
  if (!ObjectId.isValid(listingId)) {
    throw new Error("Invalid listing ID");
  }

  const title = input.title.trim();
  const description = input.description.trim();
  const location = input.location.trim();

  if (!title || !description || !location) {
    throw new Error("All required fields must be provided");
  }

  if (!ObjectId.isValid(input.categoryId)) {
    throw new Error("Invalid category");
  }

  if (!Number.isFinite(input.price) || input.price <= 0) {
    throw new Error("Price must be greater than zero");
  }

  if (!ALLOWED_CONDITIONS.includes(input.condition)) {
    throw new Error("Invalid product condition");
  }

  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const existingListing = await listingsCollection.findOne({
    _id: new ObjectId(listingId),
    sellerId,
  });

  if (!existingListing) {
    throw new Error("Listing not found or unauthorized");
  }

  if (
    existingListing.status === "SOLD" ||
    existingListing.availability === "SOLD"
  ) {
    throw new Error("Sold listings cannot be edited");
  }

  const category = await db.collection(COLLECTIONS.CATEGORIES).findOne({
    _id: new ObjectId(input.categoryId),
    isActive: true,
  });

  if (!category) {
    throw new Error("Selected category is not available");
  }

  const oldImages = existingListing.images || [];
  const keepImageIds = input.keepImageIds || [];

  const keptImages = oldImages.filter((image: { id: string }) =>
    keepImageIds.includes(image.id),
  );

  const newImageBuffers = input.imageBuffers || [];

  if (keptImages.length + newImageBuffers.length < 1) {
    throw new Error("At least one product image is required");
  }

  if (keptImages.length + newImageBuffers.length > 5) {
    throw new Error("You can upload a maximum of 5 images");
  }

  const uploadedImages = [];

  for (let i = 0; i < newImageBuffers.length; i++) {
    const optimizedBuffer = await optimizeImage(newImageBuffers[i], {
      width: 1200,
      height: 1200,
      quality: 78,
    });

    const uploadedImage = await uploadImageToImgBB(
      optimizedBuffer,
      `reloop-${Date.now()}-${i}.webp`,
    );

    uploadedImages.push({
      id: uploadedImage.id,
      url: uploadedImage.url,
      displayUrl: uploadedImage.displayUrl,
      deleteUrl: uploadedImage.deleteUrl,
    });
  }

  const finalImages = [...keptImages, ...uploadedImages];

  const now = new Date();

  // Repair old listings that may not have a slug.
  const slug =
    existingListing.slug || generateListingSlug(title, new ObjectId(listingId));

  await listingsCollection.updateOne(
    {
      _id: new ObjectId(listingId),
      sellerId,
    },
    {
      $set: {
        title,
        slug,
        description,
        categoryId: input.categoryId,
        categoryName: category.name,
        price: input.price,
        condition: input.condition,
        location,
        images: finalImages,
        status: "PENDING",
        rejectionReason: "",
        updatedAt: now,
      },
    },
  );

  return {
    id: listingId,
    title,
    slug,
    description,
    categoryId: input.categoryId,
    categoryName: category.name,
    price: input.price,
    currency: existingListing.currency || "BDT",
    condition: input.condition,
    location,
    images: finalImages.map((image) => ({
      id: image.id,
      url: image.url,
      displayUrl: image.displayUrl,
    })),
    status: "PENDING",
    rejectionReason: "",
    views: existingListing.views || 0,
    updatedAt: now,
  };
}

export async function deleteSellerListing(sellerId: string, listingId: string) {
  if (!ObjectId.isValid(listingId)) {
    throw new Error("Invalid listing ID");
  }

  const db = getDB();

  const result = await db.collection(COLLECTIONS.LISTINGS).deleteOne({
    _id: new ObjectId(listingId),
    sellerId,
  });

  if (result.deletedCount === 0) {
    throw new Error("Listing not found or unauthorized");
  }

  return true;
}
