import { ObjectId, type Filter, type Document } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export class ReviewServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ReviewServiceError";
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

function mapReview(review: any) {
  const { _id, ...rest } = review;

  return {
    ...rest,
    id: _id.toString(),
  };
}

/**
 * One review per order.
 * MongoDB unique index protects against duplicate requests.
 */
async function ensureReviewIndex() {
  const db = getDB();

  await db.collection(COLLECTIONS.REVIEWS).createIndex(
    { orderId: 1 },
    {
      unique: true,
      name: "unique_review_per_order",
    },
  );
}

/* -------------------------------------------------------
   BUYER: CREATE REVIEW
------------------------------------------------------- */

export async function createReview(
  reviewerId: string,
  input: {
    orderId?: string;
    rating?: number;
    comment?: string;
  },
) {
  const db = getDB();

  const orderId = String(input?.orderId || "").trim();
  const rating = Number(input?.rating);
  const comment = String(input?.comment || "").trim();

  if (!ObjectId.isValid(orderId)) {
    throw new ReviewServiceError("A valid order is required");
  }

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ReviewServiceError("Rating must be between 1 and 5");
  }

  if (comment.length < 5 || comment.length > 1000) {
    throw new ReviewServiceError(
      "Review comment must be between 5 and 1000 characters",
    );
  }

  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const reviewsCollection = db.collection(COLLECTIONS.REVIEWS);
  const usersCollection = db.collection(COLLECTIONS.USERS);

  await ensureReviewIndex();

  const order = await ordersCollection.findOne({
    _id: new ObjectId(orderId),
    buyerId: reviewerId,
  });

  if (!order) {
    throw new ReviewServiceError(
      "Order not found or you are not allowed to review it",
      404,
    );
  }

  if (order.status !== "DELIVERED") {
    throw new ReviewServiceError(
      "You can only review an order after it has been delivered",
      409,
    );
  }

  const existingReview = await reviewsCollection.findOne({
    orderId,
  });

  if (existingReview) {
    throw new ReviewServiceError(
      "You have already submitted a review for this order",
      409,
    );
  }

  const reviewer = await usersCollection.findOne(getUserQuery(reviewerId));

  const review = {
    orderId,
    reviewerId,
    reviewerName: reviewer?.name || "ReLoop Buyer",
    sellerId: String(order.sellerId),
    listingId: String(order.listingId),
    listingTitle: order.product?.title || "Marketplace Product",
    rating,
    comment,
    createdAt: new Date(),
  };

  try {
    const result = await reviewsCollection.insertOne(review);

    return {
      id: result.insertedId.toString(),
      ...review,
    };
  } catch (error: any) {
    if (error?.code === 11000) {
      throw new ReviewServiceError(
        "A review has already been submitted for this order",
        409,
      );
    }

    throw error;
  }
}

/* -------------------------------------------------------
   BUYER: GET MY REVIEWS
------------------------------------------------------- */

export async function getMyReviews(
  reviewerId: string,
  pageValue: unknown = 1,
  limitValue: unknown = 10,
) {
  const db = getDB();

  const requestedPage = Number(pageValue) || 1;
  const requestedLimit = Number(limitValue) || 10;

  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const limit =
    Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, 50)
      : 10;

  const skip = (page - 1) * limit;

  const query = { reviewerId };
  const reviewsCollection = db.collection(COLLECTIONS.REVIEWS);

  const [reviews, total] = await Promise.all([
    reviewsCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),

    reviewsCollection.countDocuments(query),
  ]);

  return {
    reviews: reviews.map(mapReview),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/* -------------------------------------------------------
   REVIEW STATUS: CHECK IF ORDER IS REVIEWED
------------------------------------------------------- */

export async function getOrderReviewStatus(
  reviewerId: string,
  orderId: string,
) {
  if (!ObjectId.isValid(orderId)) {
    throw new ReviewServiceError("Invalid order ID");
  }

  const db = getDB();

  const order = await db.collection(COLLECTIONS.ORDERS).findOne({
    _id: new ObjectId(orderId),
    buyerId: reviewerId,
  });

  if (!order) {
    throw new ReviewServiceError("Order not found", 404);
  }

  const review = await db.collection(COLLECTIONS.REVIEWS).findOne({
    orderId,
    reviewerId,
  });

  return {
    delivered: order.status === "DELIVERED",
    reviewed: Boolean(review),
    review: review ? mapReview(review) : null,
  };
}

/* -------------------------------------------------------
   PUBLIC: GET SELLER RATING & REVIEWS
------------------------------------------------------- */

export async function getSellerReviews(
  sellerId: string,
  pageValue: unknown = 1,
  limitValue: unknown = 10,
) {
  if (!sellerId || !sellerId.trim()) {
    throw new ReviewServiceError("Seller ID is required");
  }

  const db = getDB();

  const seller = await db
    .collection(COLLECTIONS.USERS)
    .findOne(getUserQuery(sellerId), {
      projection: {
        _id: 1,
        id: 1,
        name: 1,
        role: 1,
      },
    });

  if (!seller || seller.role !== "SELLER") {
    throw new ReviewServiceError("Seller not found", 404);
  }

  const requestedPage = Number(pageValue) || 1;
  const requestedLimit = Number(limitValue) || 10;

  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const limit =
    Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, 50)
      : 10;

  const skip = (page - 1) * limit;

  const reviewsCollection = db.collection(COLLECTIONS.REVIEWS);

  const query = { sellerId };

  const [reviews, total, ratingStats] = await Promise.all([
    reviewsCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),

    reviewsCollection.countDocuments(query),

    reviewsCollection
      .aggregate([
        { $match: query },
        {
          $group: {
            _id: "$rating",
            count: { $sum: 1 },
            totalRating: { $sum: "$rating" },
          },
        },
      ])
      .toArray(),
  ]);

  const ratingBreakdown = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  let totalRating = 0;

  for (const item of ratingStats) {
    const rating = Number(item._id);
    const count = Number(item.count);

    if (rating >= 1 && rating <= 5) {
      ratingBreakdown[rating as 1 | 2 | 3 | 4 | 5] = count;
      totalRating += Number(item.totalRating);
    }
  }

  return {
    seller: {
      id: seller.id || seller._id.toString(),
      name: seller.name || "ReLoop Seller",
    },

    rating: {
      average: total > 0 ? Number((totalRating / total).toFixed(1)) : 0,
      totalReviews: total,
      breakdown: ratingBreakdown,
    },

    reviews: reviews.map(mapReview),

    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
