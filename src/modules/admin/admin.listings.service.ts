import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export type AdminListingStatus = "PENDING" | "APPROVED" | "REJECTED" | "SOLD";

export type AdminListingFilter = "ALL" | AdminListingStatus;

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildUserQuery(userId: string) {
  const conditions: Record<string, unknown>[] = [
    { id: userId },
    { _id: userId },
  ];

  if (ObjectId.isValid(userId)) {
    conditions.push({ _id: new ObjectId(userId) });
  }

  return { $or: conditions };
}

/* -------------------------------------------------------
   FORMAT ADMIN LISTING
------------------------------------------------------- */

function formatListing(
  listing: Record<string, any>,
  seller?: Record<string, any> | null,
) {
  return {
    id: listing._id.toString(),
    title: listing.title || "",
    description: listing.description || "",
    categoryId: listing.categoryId || "",
    categoryName: listing.categoryName || "",
    price: listing.price || 0,
    currency: listing.currency || "BDT",
    condition: listing.condition || "GOOD",
    location: listing.location || "",

    images: (listing.images || []).map((image: any) => ({
      id: image.id || "",
      url: image.url || "",
      displayUrl: image.displayUrl || image.url || "",
    })),

    status: listing.status || "PENDING",
    availability: listing.availability || "AVAILABLE",

    rejectionReason: listing.rejectionReason || "",
    views: listing.views || 0,

    // Admin removal information
    isRemoved: listing.isRemoved === true,
    removalReason: listing.removalReason || "",
    removedBy: listing.removedBy || null,
    removedAt: listing.removedAt || null,

    seller: {
      id: seller?.id || seller?._id?.toString() || listing.sellerId || "",
      name: seller?.name || "Unknown Seller",
      email: seller?.email || "",
      profileImage: seller?.profileImage || "",
    },

    reviewedBy: listing.reviewedBy || null,
    reviewedAt: listing.reviewedAt || null,

    createdAt: listing.createdAt || null,
    updatedAt: listing.updatedAt || null,
  };
}

/* -------------------------------------------------------
   GET SELLER
------------------------------------------------------- */

async function getSellerForListing(sellerId: string) {
  const db = getDB();

  return db.collection(COLLECTIONS.USERS).findOne(buildUserQuery(sellerId), {
    projection: {
      _id: 1,
      id: 1,
      name: 1,
      email: 1,
      profileImage: 1,
    },
  });
}

/* -------------------------------------------------------
   GET ALL LISTINGS FOR ADMIN
------------------------------------------------------- */

export async function getAdminListings(params: {
  page?: unknown;
  limit?: unknown;
  search?: unknown;
  status?: unknown;
}) {
  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const requestedPage = Number(params.page) || 1;
  const requestedLimit = Number(params.limit) || DEFAULT_LIMIT;

  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const limit =
    Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

  const search = typeof params.search === "string" ? params.search.trim() : "";

  const status = String(params.status || "ALL").toUpperCase();

  const allowedStatuses = ["ALL", "PENDING", "APPROVED", "REJECTED", "SOLD"];

  if (!allowedStatuses.includes(status)) {
    throw new Error("Invalid listing status filter");
  }

  const query: Record<string, any> = {};

  if (status !== "ALL") {
    query.status = status;
  }

  if (search) {
    const searchRegex = {
      $regex: escapeRegex(search),
      $options: "i",
    };

    query.$or = [
      { title: searchRegex },
      { description: searchRegex },
      { categoryName: searchRegex },
      { location: searchRegex },
    ];
  }

  const skip = (page - 1) * limit;

  const [totalListings, listings] = await Promise.all([
    listingsCollection.countDocuments(query),

    listingsCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);

  const formattedListings = await Promise.all(
    listings.map(async (listing) => {
      const seller = await getSellerForListing(String(listing.sellerId || ""));

      return formatListing(listing, seller);
    }),
  );

  const totalPages = Math.ceil(totalListings / limit);

  return {
    listings: formattedListings,

    pagination: {
      page,
      limit,
      total: totalListings,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}

/* -------------------------------------------------------
   GET SINGLE LISTING DETAILS
------------------------------------------------------- */

export async function getAdminListingById(listingId: string) {
  if (!ObjectId.isValid(listingId)) {
    throw new Error("Invalid listing ID");
  }

  const db = getDB();

  const listing = await db.collection(COLLECTIONS.LISTINGS).findOne({
    _id: new ObjectId(listingId),
  });

  if (!listing) {
    throw new Error("Listing not found");
  }

  const seller = await getSellerForListing(String(listing.sellerId || ""));

  return formatListing(listing, seller);
}

/* -------------------------------------------------------
   APPROVE OR REJECT LISTING
------------------------------------------------------- */

export async function updateAdminListingStatus(
  listingId: string,
  adminId: string,
  status: "APPROVED" | "REJECTED",
  rejectionReason = "",
) {
  if (!ObjectId.isValid(listingId)) {
    throw new Error("Invalid listing ID");
  }

  if (status !== "APPROVED" && status !== "REJECTED") {
    throw new Error("Status must be APPROVED or REJECTED");
  }

  const reason = rejectionReason.trim();

  if (status === "REJECTED" && !reason) {
    throw new Error("Rejection reason is required");
  }

  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const listing = await listingsCollection.findOne({
    _id: new ObjectId(listingId),
  });

  if (!listing) {
    throw new Error("Listing not found");
  }

  if (listing.isRemoved === true) {
    throw new Error("Removed listings cannot be reviewed");
  }

  if (listing.status !== "PENDING") {
    throw new Error("Only pending listings can be reviewed");
  }

  const now = new Date();

  const updateResult = await listingsCollection.updateOne(
    {
      _id: new ObjectId(listingId),
      status: "PENDING",
      isRemoved: { $ne: true },
    },
    {
      $set: {
        status,
        rejectionReason: status === "REJECTED" ? reason : "",
        reviewedBy: adminId,
        reviewedAt: now,
        updatedAt: now,
      },
    },
  );

  if (updateResult.modifiedCount === 0) {
    throw new Error("Listing has already been reviewed");
  }

  return getAdminListingById(listingId);
}

/* -------------------------------------------------------
   REMOVE LISTING BY ADMIN

   Soft removal:
   - Keep the listing document.
   - Preserve order history.
   - Hide the listing from the public marketplace.
   - Store admin and removal reason.
------------------------------------------------------- */

export async function removeAdminListing(
  listingId: string,
  adminId: string,
  removalReason: string,
) {
  if (!ObjectId.isValid(listingId)) {
    throw new Error("Invalid listing ID");
  }

  const reason = removalReason.trim();

  if (reason.length < 5 || reason.length > 500) {
    throw new Error("Removal reason must be between 5 and 500 characters");
  }

  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const listingObjectId = new ObjectId(listingId);

  const listing = await listingsCollection.findOne({
    _id: listingObjectId,
  });

  if (!listing) {
    throw new Error("Listing not found");
  }

  if (listing.isRemoved === true) {
    throw new Error("Listing has already been removed");
  }

  // Do not remove a listing while an active checkout reservation exists.
  if (listing.availability === "RESERVED") {
    throw new Error(
      "This listing has an active checkout reservation and cannot be removed yet",
    );
  }

  const now = new Date();

  const result = await listingsCollection.updateOne(
    {
      _id: listingObjectId,
      isRemoved: { $ne: true },
      availability: { $ne: "RESERVED" },
    },
    {
      $set: {
        isRemoved: true,
        removalReason: reason,
        removedBy: adminId,
        removedAt: now,
        updatedAt: now,
      },
    },
  );

  if (result.modifiedCount === 0) {
    const latestListing = await listingsCollection.findOne({
      _id: listingObjectId,
    });

    if (!latestListing) {
      throw new Error("Listing not found");
    }

    if (latestListing.isRemoved === true) {
      throw new Error("Listing has already been removed");
    }

    throw new Error("Listing could not be removed. Refresh and try again.");
  }

  return getAdminListingById(listingId);
}
