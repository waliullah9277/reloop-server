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

/**
 * Listing references are stored as strings in current order/payment
 * documents. ObjectId is included as well to protect legacy records
 * that may have stored the reference as an ObjectId.
 */
function getListingReferenceValues(listingId: string) {
  const values: Array<string | ObjectId> = [listingId];

  if (ObjectId.isValid(listingId)) {
    values.push(new ObjectId(listingId));
  }

  return values;
}

/**
 * Check every collection that may contain historical listing references.
 * A listing with related history is archived instead of hard-deleted.
 */
async function getListingHistory(listingId: string) {
  const db = getDB();

  const listingReference = {
    $in: getListingReferenceValues(listingId),
  };

  const [order, payment, review] = await Promise.all([
    db.collection(COLLECTIONS.ORDERS).findOne({
      listingId: listingReference,
    }),

    db.collection(COLLECTIONS.PAYMENTS).findOne({
      listingId: listingReference,
    }),

    db.collection(COLLECTIONS.REVIEWS).findOne({
      listingId: listingReference,
    }),
  ]);

  return {
    hasOrders: Boolean(order),
    hasPayments: Boolean(payment),
    hasReviews: Boolean(review),
    hasHistory: Boolean(order || payment || review),
  };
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

// ==========================================
// CREATE SELLER LISTING
// ==========================================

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
  const listingId = new ObjectId();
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

// ==========================================
// GET SELLER LISTINGS
// ==========================================

export async function getSellerListings(
  sellerId: string,
  page = 1,
  limit = 10,
) {
  const db = getDB();

  const safePage = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const skip = (safePage - 1) * safeLimit;

  // Archived listings remain in MongoDB for historical records,
  // but are hidden from the seller's active listing screen.
  const query = {
    sellerId,
    isRemoved: { $ne: true },
  };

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

// ==========================================
// UPDATE SELLER LISTING
// ==========================================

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
  const listingObjectId = new ObjectId(listingId);

  const existingListing = await listingsCollection.findOne({
    _id: listingObjectId,
    sellerId,
  });

  if (!existingListing) {
    throw new Error("Listing not found or unauthorized");
  }

  if (existingListing.isRemoved === true) {
    throw new Error("Removed listings cannot be edited");
  }

  // Never edit during an active checkout.
  if (existingListing.availability === "RESERVED") {
    throw new Error(
      "This listing is currently reserved during checkout and cannot be edited",
    );
  }

  if (
    existingListing.status === "SOLD" ||
    existingListing.availability === "SOLD"
  ) {
    throw new Error("Sold listings cannot be edited");
  }

  // Keep all listing history unchanged.
  const listingHistory = await getListingHistory(listingId);

  if (listingHistory.hasHistory) {
    throw new Error(
      "This listing has order, payment or review history and cannot be edited. Create a new listing to preserve historical records",
    );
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

  const slug =
    existingListing.slug || generateListingSlug(title, listingObjectId);

  // Conditional update prevents a checkout reservation or removal
  // happening during image upload from being overwritten.
  const updateResult = await listingsCollection.updateOne(
    {
      _id: listingObjectId,
      sellerId,
      isRemoved: { $ne: true },
      availability: { $nin: ["RESERVED", "SOLD"] },
      status: { $ne: "SOLD" },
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

  if (updateResult.matchedCount === 0) {
    throw new Error(
      "This listing changed or became reserved while you were editing. Refresh and try again",
    );
  }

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

// ==========================================
// DELETE / ARCHIVE SELLER LISTING
// ==========================================

export async function deleteSellerListing(sellerId: string, listingId: string) {
  if (!ObjectId.isValid(listingId)) {
    throw new Error("Invalid listing ID");
  }

  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const listingObjectId = new ObjectId(listingId);

  const existingListing = await listingsCollection.findOne({
    _id: listingObjectId,
    sellerId,
  });

  if (!existingListing) {
    throw new Error("Listing not found or unauthorized");
  }

  if (existingListing.isRemoved === true) {
    throw new Error("This listing has already been removed");
  }

  // A live checkout must finish, fail or expire first.
  if (existingListing.availability === "RESERVED") {
    throw new Error(
      "This listing has an active checkout reservation. Please wait until checkout is completed or expires before removing it",
    );
  }

  const history = await getListingHistory(listingId);
  const now = new Date();

  if (history.hasHistory) {
    // Preserve the listing document for historical order/payment/review
    // references. Mark it as removed and make it unavailable for sale.
    const archiveResult = await listingsCollection.updateOne(
      {
        _id: listingObjectId,
        sellerId,
        isRemoved: { $ne: true },
        availability: { $ne: "RESERVED" },
      },
      {
        $set: {
          isRemoved: true,

          // Preserve the original moderation status for audit.
          statusBeforeRemoval: existingListing.status || "PENDING",

          // Rejected status prevents the old listing from being purchased
          // through the existing checkout/order status filters.
          status: "REJECTED",

          removalReason: "Removed by seller; historical records preserved",

          removedBy: sellerId,
          removedAt: now,
          updatedAt: now,
        },
      },
    );

    if (archiveResult.modifiedCount === 0) {
      throw new Error(
        "This listing could not be removed because its state changed. Refresh and try again",
      );
    }

    return {
      mode: "ARCHIVED" as const,
      historicalRecordsPreserved: true,
    };
  }

  // Permanently delete only when no order, payment or review references exist.
  // This reservation guard prevents a checkout racing with deletion.
  const deleteResult = await listingsCollection.deleteOne({
    _id: listingObjectId,
    sellerId,
    isRemoved: { $ne: true },
    availability: { $ne: "RESERVED" },
  });

  if (deleteResult.deletedCount === 0) {
    const latestListing = await listingsCollection.findOne({
      _id: listingObjectId,
      sellerId,
    });

    if (!latestListing) {
      throw new Error("Listing not found or unauthorized");
    }

    if (latestListing.availability === "RESERVED") {
      throw new Error(
        "This listing has an active checkout reservation and cannot be removed yet",
      );
    }

    throw new Error(
      "This listing changed while being removed. Refresh and try again",
    );
  }

  return {
    mode: "DELETED" as const,
    historicalRecordsPreserved: true,
  };
}
