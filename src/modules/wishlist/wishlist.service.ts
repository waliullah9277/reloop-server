import { ObjectId, type Filter, type Document } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export class WishlistServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "WishlistServiceError";
    this.statusCode = statusCode;
  }
}

function getUserQuery(userId: string): Filter<Document> {
  const alternatives: Filter<Document>[] = [{ id: userId }];

  if (ObjectId.isValid(userId)) {
    alternatives.push({ _id: new ObjectId(userId) });
  }

  return { $or: alternatives };
}

function normalizeWishlistIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const ids = value
    .map((item) => String(item))
    .filter((id) => ObjectId.isValid(id));

  return [...new Set(ids)];
}

async function getWishlistSeller(sellerId: string) {
  const db = getDB();

  const seller = await db.collection(COLLECTIONS.USERS).findOne({
    ...getUserQuery(sellerId),
    role: "SELLER",
    sellerStatus: "APPROVED",
    isBanned: { $ne: true },
  });

  if (!seller) {
    return null;
  }

  return {
    id: String(seller.id || seller._id.toString()),
    name: seller.name || "ReLoop Seller",
    businessName: seller.businessName || "",
    profileImage: seller.profileImage || "",
  };
}

function mapWishlistListing(listing: any, seller: any) {
  return {
    id: listing._id.toString(),
    title: listing.title || "ReLoop Product",
    description: listing.description || "",
    categoryId: String(listing.categoryId || ""),
    categoryName: listing.categoryName || "Marketplace",
    price: Number(listing.price || 0),
    currency: listing.currency || "BDT",
    condition: listing.condition || "GOOD",
    location: listing.location || "",
    images: (listing.images || []).map((image: any) => ({
      id: image.id || "",
      url: image.url || "",
      displayUrl: image.displayUrl || image.url || "",
    })),
    seller,
    availability: listing.availability || "AVAILABLE",
    views: Number(listing.views || 0),
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
  };
}

/* -------------------------------------------------------
   GET MY WISHLIST
------------------------------------------------------- */

export async function getMyWishlist(userId: string) {
  const db = getDB();

  const usersCollection = db.collection(COLLECTIONS.USERS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const user = await usersCollection.findOne(getUserQuery(userId));

  if (!user) {
    throw new WishlistServiceError("User account was not found", 404);
  }

  const wishlistIds = normalizeWishlistIds(user.wishlist);

  if (
    !Array.isArray(user.wishlist) ||
    wishlistIds.length !== user.wishlist.length
  ) {
    await usersCollection.updateOne(getUserQuery(userId), {
      $set: {
        wishlist: wishlistIds,
      },
    });
  }

  if (wishlistIds.length === 0) {
    return {
      wishlist: [],
      wishlistCount: 0,
    };
  }

  const listingObjectIds = wishlistIds.map((id) => new ObjectId(id));

  const listings = await listingsCollection
    .find({
      _id: { $in: listingObjectIds },
      status: "APPROVED",
    })
    .toArray();

  const listingMap = new Map(
    listings.map((listing) => [listing._id.toString(), listing]),
  );

  const availableWishlistIds = wishlistIds.filter((id) => listingMap.has(id));

  if (availableWishlistIds.length !== wishlistIds.length) {
    await usersCollection.updateOne(getUserQuery(userId), {
      $set: {
        wishlist: availableWishlistIds,
      },
    });
  }

  const orderedListings = availableWishlistIds
    .map((id) => listingMap.get(id))
    .filter(Boolean);

  const sellerIds = [
    ...new Set(
      orderedListings
        .map((listing: any) => String(listing.sellerId || ""))
        .filter(Boolean),
    ),
  ];

  const sellerResults = await Promise.all(
    sellerIds.map(async (sellerId) => ({
      sellerId,
      seller: await getWishlistSeller(sellerId),
    })),
  );

  const sellerMap = new Map(
    sellerResults.map(({ sellerId, seller }) => [sellerId, seller]),
  );

  const wishlist = orderedListings.map((listing: any) =>
    mapWishlistListing(
      listing,
      sellerMap.get(String(listing.sellerId)) || null,
    ),
  );

  return {
    wishlist,
    wishlistCount: wishlist.length,
  };
}

/* -------------------------------------------------------
   ADD PRODUCT TO WISHLIST
------------------------------------------------------- */

export async function addToWishlist(userId: string, listingId: string) {
  if (!ObjectId.isValid(listingId)) {
    throw new WishlistServiceError("Invalid product ID");
  }

  const db = getDB();

  const usersCollection = db.collection(COLLECTIONS.USERS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const user = await usersCollection.findOne(getUserQuery(userId));

  if (!user) {
    throw new WishlistServiceError("User account was not found", 404);
  }

  const listing = await listingsCollection.findOne({
    _id: new ObjectId(listingId),
    status: "APPROVED",
  });

  if (!listing) {
    throw new WishlistServiceError(
      "This product is not available in the marketplace",
      404,
    );
  }

  if (String(listing.sellerId) === userId) {
    throw new WishlistServiceError(
      "You cannot add your own product to your wishlist",
    );
  }

  if (listing.availability === "RESERVED") {
    throw new WishlistServiceError("This product is currently reserved", 409);
  }

  if (listing.availability === "SOLD") {
    throw new WishlistServiceError("This product has already been sold", 409);
  }

  await usersCollection.updateOne(getUserQuery(userId), {
    $addToSet: {
      wishlist: listingId,
    },
    $set: {
      updatedAt: new Date(),
    },
  });

  const updatedUser = await usersCollection.findOne(getUserQuery(userId), {
    projection: {
      wishlist: 1,
    },
  });

  const wishlistCount = normalizeWishlistIds(updatedUser?.wishlist).length;

  return {
    listingId,
    isWishlisted: true,
    wishlistCount,
  };
}

/* -------------------------------------------------------
   REMOVE PRODUCT FROM WISHLIST
------------------------------------------------------- */

export async function removeFromWishlist(userId: string, listingId: string) {
  if (!ObjectId.isValid(listingId)) {
    throw new WishlistServiceError("Invalid product ID");
  }

  const db = getDB();

  const usersCollection = db.collection(COLLECTIONS.USERS);

  const user = await usersCollection.findOne(getUserQuery(userId));

  if (!user) {
    throw new WishlistServiceError("User account was not found", 404);
  }

  await usersCollection.updateOne(getUserQuery(userId), {
    $pull: {
      wishlist: listingId,
    },
    $set: {
      updatedAt: new Date(),
    },
  } as any);

  const updatedUser = await usersCollection.findOne(getUserQuery(userId), {
    projection: {
      wishlist: 1,
    },
  });

  const wishlistCount = normalizeWishlistIds(updatedUser?.wishlist).length;

  return {
    listingId,
    isWishlisted: false,
    wishlistCount,
  };
}
