import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export class ListingReviewsError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ListingReviewsError";
    this.statusCode = statusCode;
  }
}

function mapReview(review: any) {
  const { _id, ...rest } = review;

  return {
    ...rest,
    id: _id.toString(),
  };
}

export async function getListingReviews(
  listingId: string,
  pageValue: unknown = 1,
  limitValue: unknown = 10,
) {
  if (!ObjectId.isValid(listingId)) {
    throw new ListingReviewsError("Invalid listing ID", 400);
  }

  const db = getDB();

  const listing = await db
    .collection(COLLECTIONS.LISTINGS)
    .findOne(
      { _id: new ObjectId(listingId) },
      { projection: { _id: 1, title: 1 } },
    );

  if (!listing) {
    throw new ListingReviewsError("Listing not found", 404);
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

  // Only reviews belonging to this exact listing.
  const query = { listingId };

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

  const breakdown: Record<1 | 2 | 3 | 4 | 5, number> = {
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
      breakdown[rating as 1 | 2 | 3 | 4 | 5] = Number(item.count);
      totalRating += Number(item.totalRating);
    }
  }

  return {
    listing: {
      id: listing._id.toString(),
      title: listing.title || "Marketplace Product",
    },
    rating: {
      average: total > 0 ? Number((totalRating / total).toFixed(1)) : 0,
      totalReviews: total,
      breakdown,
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
