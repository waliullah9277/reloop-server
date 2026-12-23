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

  const listing = {
    title,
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

  const result = await db.collection(COLLECTIONS.LISTINGS).insertOne(listing);

  return {
    id: result.insertedId.toString(),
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
    status: listing.status,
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