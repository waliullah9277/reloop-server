import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export class AdminReviewServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "AdminReviewServiceError";
    this.statusCode = statusCode;
  }
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatReview(review: Record<string, any>) {
  const { _id, ...rest } = review;

  return {
    ...rest,
    id: _id?.toString() || review.id || "",
  };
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
   ADMIN: GET ALL REVIEWS
------------------------------------------------------- */

export async function getAdminReviews(params: {
  page?: unknown;
  limit?: unknown;
  search?: unknown;
  rating?: unknown;
}) {
  const db = getDB();
  const reviewsCollection = db.collection(COLLECTIONS.REVIEWS);

  const { page, limit, skip } = getPagination(params.page, params.limit);

  const search = typeof params.search === "string" ? params.search.trim() : "";

  const rating = String(params.rating || "ALL").toUpperCase();

  const allowedRatings = ["ALL", "1", "2", "3", "4", "5"];

  if (!allowedRatings.includes(rating)) {
    throw new AdminReviewServiceError("Invalid review rating filter");
  }

  const query: Record<string, any> = {};

  if (rating !== "ALL") {
    query.rating = Number(rating);
  }

  if (search) {
    const searchRegex = {
      $regex: escapeRegex(search),
      $options: "i",
    };

    query.$or = [
      { reviewerName: searchRegex },
      { listingTitle: searchRegex },
      { comment: searchRegex },
      { orderId: searchRegex },
      { reviewerId: searchRegex },
      { sellerId: searchRegex },
    ];
  }

  const [reviews, total] = await Promise.all([
    reviewsCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),

    reviewsCollection.countDocuments(query),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    reviews: reviews.map((review) => formatReview(review)),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}

/* -------------------------------------------------------
   ADMIN: GET REVIEW SUMMARY
------------------------------------------------------- */

export async function getAdminReviewsSummary() {
  const db = getDB();
  const reviewsCollection = db.collection(COLLECTIONS.REVIEWS);

  const [totalReviews, ratingStats] = await Promise.all([
    reviewsCollection.countDocuments(),

    reviewsCollection
      .aggregate([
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

  const ratingBreakdown: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  let totalRating = 0;

  for (const item of ratingStats) {
    const rating = Number(item._id);

    if (rating >= 1 && rating <= 5) {
      ratingBreakdown[rating as 1 | 2 | 3 | 4 | 5] = Number(item.count);

      totalRating += Number(item.totalRating);
    }
  }

  return {
    totalReviews,
    averageRating:
      totalReviews > 0 ? Number((totalRating / totalReviews).toFixed(1)) : 0,
    ratingBreakdown,
  };
}

/* -------------------------------------------------------
   ADMIN: GET SINGLE REVIEW
------------------------------------------------------- */

export async function getAdminReviewById(reviewId: string) {
  if (!ObjectId.isValid(reviewId)) {
    throw new AdminReviewServiceError("Invalid review ID");
  }

  const db = getDB();

  const review = await db.collection(COLLECTIONS.REVIEWS).findOne({
    _id: new ObjectId(reviewId),
  });

  if (!review) {
    throw new AdminReviewServiceError("Review not found", 404);
  }

  return formatReview(review);
}

/* -------------------------------------------------------
   ADMIN: DELETE REVIEW
------------------------------------------------------- */

export async function deleteAdminReview(reviewId: string) {
  if (!ObjectId.isValid(reviewId)) {
    throw new AdminReviewServiceError("Invalid review ID");
  }

  const db = getDB();

  const reviewsCollection = db.collection(COLLECTIONS.REVIEWS);

  const result = await reviewsCollection.deleteOne({
    _id: new ObjectId(reviewId),
  });

  if (result.deletedCount === 0) {
    throw new AdminReviewServiceError("Review not found", 404);
  }

  return {
    id: reviewId,
  };
}
