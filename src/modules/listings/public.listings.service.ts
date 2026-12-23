import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 48;

const ALLOWED_CONDITIONS = ["NEW", "LIKE_NEW", "GOOD", "FAIR"] as const;

export type PublicListingCondition = (typeof ALLOWED_CONDITIONS)[number];

export type PublicListingSort = "NEWEST" | "PRICE_LOW" | "PRICE_HIGH";

export type GetPublicListingsParams = {
  page?: unknown;
  limit?: unknown;
  search?: unknown;
  categoryId?: unknown;
  condition?: unknown;
  minPrice?: unknown;
  maxPrice?: unknown;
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

function getSort(sortValue: unknown) {
  const sort = String(sortValue || "NEWEST").toUpperCase();

  switch (sort) {
    case "PRICE_LOW":
      return { price: 1 as const, createdAt: -1 as const };

    case "PRICE_HIGH":
      return { price: -1 as const, createdAt: -1 as const };

    case "NEWEST":
    default:
      return { createdAt: -1 as const };
  }
}

export async function getPublicListings(params: GetPublicListingsParams) {
  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const categoriesCollection = db.collection(COLLECTIONS.CATEGORIES);
  const usersCollection = db.collection(COLLECTIONS.USERS);

  const { page, limit, skip } = getPagination(params.page, params.limit);

  const query: Record<string, any> = {
    status: "APPROVED",
  };

  // Only show listings belonging to active categories.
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

  query.categoryId = { $in: activeCategoryIds };

  // Search by product title, description, category or location.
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

  // Category filter.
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

  // Condition filter.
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

  // Price filters.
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

  const sort = getSort(params.sort);

  const [total, result] = await Promise.all([
    listingsCollection.countDocuments(query),

    listingsCollection.find(query).sort(sort).skip(skip).limit(limit).toArray(),
  ]);

  // Collect seller IDs for public seller information.
  const sellerIds = [
    ...new Set(
      result.map((listing) => String(listing.sellerId || "")).filter(Boolean),
    ),
  ];

  const sellerObjectIds = sellerIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  let sellers: any[] = [];

  if (sellerIds.length > 0) {
    sellers = await usersCollection
      .find({
        $or: [
          { id: { $in: sellerIds } },
          ...(sellerObjectIds.length > 0
            ? [{ _id: { $in: sellerObjectIds } }]
            : []),
        ],
        role: "SELLER",
        sellerStatus: "APPROVED",
        isBanned: { $ne: true },
      })
      .project({
        id: 1,
        name: 1,
        businessName: 1,
        profileImage: 1,
      })
      .toArray();
  }

  const sellerMap = new Map<string, any>();

  sellers.forEach((seller) => {
    const sellerData = {
      id: seller.id || seller._id.toString(),
      name: seller.name || "ReLoop Seller",
      businessName: seller.businessName || "",
      profileImage: seller.profileImage || "",
    };

    sellerMap.set(String(seller.id || ""), sellerData);
    sellerMap.set(seller._id.toString(), sellerData);
  });

  const listings = result.map((listing) => ({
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
      displayUrl: image.displayUrl || image.url,
    })),
    seller: sellerMap.get(String(listing.sellerId)) || {
      id: String(listing.sellerId || ""),
      name: "ReLoop Seller",
      businessName: "",
      profileImage: "",
    },
    views: listing.views || 0,
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
  }));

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
