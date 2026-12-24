import { ObjectId, type Sort } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";
import { cleanupExpiredListingReservations } from "../payments/payments.service.js";

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 48;

const ALLOWED_CONDITIONS = ["NEW", "LIKE_NEW", "GOOD", "FAIR"] as const;

export type PublicListingCondition = (typeof ALLOWED_CONDITIONS)[number];

export type GetPublicListingsParams = {
  page?: unknown;
  limit?: unknown;
  search?: unknown;
  categoryId?: unknown;
  condition?: unknown;
  minPrice?: unknown;
  maxPrice?: unknown;
  location?: unknown;
  sort?: unknown;
};

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getPagination(pageValue: unknown, limitValue: unknown) {
  const requestedPage = Number(pageValue) || 1;
  const requestedLimit = Number(limitValue) || DEFAULT_LIMIT;

  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const limit =
    Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

/* -------------------------------------------------------
   SORTING
------------------------------------------------------- */

function getSort(sortValue: unknown): Sort {
  const sort = String(sortValue || "NEWEST").toUpperCase();

  switch (sort) {
    case "PRICE_LOW":
      return { price: 1, createdAt: -1 };

    case "PRICE_HIGH":
      return { price: -1, createdAt: -1 };

    case "POPULAR":
      return { views: -1, createdAt: -1 };

    case "NEWEST":
    default:
      return { createdAt: -1 };
  }
}

/* -------------------------------------------------------
   PUBLIC SELLER INFORMATION
------------------------------------------------------- */

async function getPublicSeller(sellerId: string) {
  const db = getDB();

  const sellerQuery: Record<string, any> = {
    role: "SELLER",
    sellerStatus: "APPROVED",
    isBanned: { $ne: true },
    $or: [{ id: sellerId }],
  };

  if (ObjectId.isValid(sellerId)) {
    sellerQuery.$or.push({ _id: new ObjectId(sellerId) });
  }

  const seller = await db.collection(COLLECTIONS.USERS).findOne(sellerQuery);

  if (!seller) return null;

  return {
    id: String(seller.id || seller._id.toString()),
    name: seller.name || "ReLoop Seller",
    businessName: seller.businessName || "",
    profileImage: seller.profileImage || "",
  };
}

/* -------------------------------------------------------
   MAP PUBLIC LISTING
------------------------------------------------------- */

function mapPublicListing(listing: any, seller: any) {
  return {
    id: listing._id.toString(),
    title: listing.title,
    description: listing.description,
    categoryId: listing.categoryId,
    categoryName: listing.categoryName,
    price: listing.price,
    currency: listing.currency || "BDT",
    condition: listing.condition,
    availability: listing.availability || "AVAILABLE",
    location: listing.location,
    images: (listing.images || []).map((image: any) => ({
      id: image.id,
      url: image.url,
      displayUrl: image.displayUrl || image.url,
    })),
    seller,
    views: listing.views || 0,
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
  };
}

/* -------------------------------------------------------
   GET PUBLIC LISTINGS
------------------------------------------------------- */

export async function getPublicListings(params: GetPublicListingsParams) {
  // Release expired unpaid reservations before querying public listings.
  await cleanupExpiredListingReservations();

  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const categoriesCollection = db.collection(COLLECTIONS.CATEGORIES);

  const { page, limit, skip } = getPagination(params.page, params.limit);

  // Only active categories are visible publicly.
  const activeCategories = await categoriesCollection
    .find({ isActive: true })
    .project({ _id: 1 })
    .toArray();

  const activeCategoryIds = activeCategories.map((category) =>
    category._id.toString(),
  );

  if (activeCategoryIds.length === 0) {
    return {
      listings: [],
      pagination: {
        page,
        limit,
        total: 0,
        totalPages: 0,
      },
    };
  }

  const query: Record<string, any> = {
    status: "APPROVED",

    // SOLD products remain visible.
    // RESERVED products remain hidden publicly.
    availability: { $ne: "RESERVED" },

    categoryId: { $in: activeCategoryIds },
  };

  // ==========================================
  // SEARCH BY TITLE, DESCRIPTION AND LOCATION
  // ==========================================

  const search = typeof params.search === "string" ? params.search.trim() : "";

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

  // ==========================================
  // CATEGORY FILTER
  // ==========================================

  const categoryId =
    typeof params.categoryId === "string" ? params.categoryId.trim() : "";

  if (categoryId) {
    if (!ObjectId.isValid(categoryId)) {
      throw new Error("Invalid category ID");
    }

    if (!activeCategoryIds.includes(categoryId)) {
      return {
        listings: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
        },
      };
    }

    query.categoryId = categoryId;
  }

  // ==========================================
  // CONDITION FILTER
  // ==========================================

  const condition =
    typeof params.condition === "string"
      ? params.condition.toUpperCase()
      : "ALL";

  if (condition !== "ALL") {
    if (!ALLOWED_CONDITIONS.includes(condition as PublicListingCondition)) {
      throw new Error("Invalid product condition");
    }

    query.condition = condition;
  }

  // ==========================================
  // MINIMUM AND MAXIMUM PRICE
  // ==========================================

  const minPrice =
    params.minPrice !== undefined && params.minPrice !== ""
      ? Number(params.minPrice)
      : undefined;

  const maxPrice =
    params.maxPrice !== undefined && params.maxPrice !== ""
      ? Number(params.maxPrice)
      : undefined;

  if (minPrice !== undefined && (!Number.isFinite(minPrice) || minPrice < 0)) {
    throw new Error("Invalid minimum price");
  }

  if (maxPrice !== undefined && (!Number.isFinite(maxPrice) || maxPrice < 0)) {
    throw new Error("Invalid maximum price");
  }

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new Error("Minimum price cannot exceed maximum price");
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    query.price = {};

    if (minPrice !== undefined) {
      query.price.$gte = minPrice;
    }

    if (maxPrice !== undefined) {
      query.price.$lte = maxPrice;
    }
  }

  // ==========================================
  // DEDICATED LOCATION FILTER
  // ==========================================

  const location =
    typeof params.location === "string" ? params.location.trim() : "";

  if (location) {
    if (location.length > 100) {
      throw new Error("Location filter cannot exceed 100 characters");
    }

    query.location = {
      $regex: escapeRegex(location),
      $options: "i",
    };
  }

  // ==========================================
  // DATABASE QUERY
  // Search, filters, sorting and pagination
  // are all processed by MongoDB.
  // ==========================================

  const [total, result] = await Promise.all([
    listingsCollection.countDocuments(query),

    listingsCollection
      .find(query)
      .sort(getSort(params.sort))
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);

  // ==========================================
  // PUBLIC SELLER INFORMATION
  // ==========================================

  const sellerIds = [
    ...new Set(
      result.map((listing) => String(listing.sellerId || "")).filter(Boolean),
    ),
  ];

  const sellers = await Promise.all(
    sellerIds.map(async (sellerId) => ({
      sellerId,
      seller: await getPublicSeller(sellerId),
    })),
  );

  const sellerMap = new Map(
    sellers.map(({ sellerId, seller }) => [sellerId, seller]),
  );

  const listings = result.map((listing) =>
    mapPublicListing(listing, sellerMap.get(String(listing.sellerId)) || null),
  );

  return {
    listings,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/* -------------------------------------------------------
   GET SINGLE PUBLIC LISTING
------------------------------------------------------- */

export async function getPublicListingById(listingId: string | string[]) {
  await cleanupExpiredListingReservations();

  const db = getDB();

  if (typeof listingId !== "string" || !ObjectId.isValid(listingId)) {
    throw new Error("Invalid listing ID");
  }

  const listing = await db.collection(COLLECTIONS.LISTINGS).findOne({
    _id: new ObjectId(listingId),
    status: "APPROVED",

    // A sold listing can still be viewed.
    // A reserved listing cannot be viewed publicly.
    availability: { $ne: "RESERVED" },
  });

  if (!listing) {
    throw new Error("Listing not found");
  }

  if (!ObjectId.isValid(String(listing.categoryId))) {
    throw new Error("Listing not found");
  }

  const category = await db.collection(COLLECTIONS.CATEGORIES).findOne({
    _id: new ObjectId(String(listing.categoryId)),
    isActive: true,
  });

  if (!category) {
    throw new Error("Listing not found");
  }

  const seller = await getPublicSeller(String(listing.sellerId));

  return mapPublicListing(listing, seller);
}
