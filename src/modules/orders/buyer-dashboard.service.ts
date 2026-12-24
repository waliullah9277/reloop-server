import { ObjectId, type Document, type Filter } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

type BuyerOrderStatsRow = {
  _id: null;
  totalOrders: number;
  totalSpent: number;
  activeOrders: number;
  completedOrders: number;
};

type BuyerDashboardResult = {
  buyer: {
    name: string;
  };
  stats: {
    totalOrders: number;
    totalSpent: number;
    activeOrders: number;
    completedOrders: number;
    wishlistCount: number;
    totalReviews: number;
  };
  recentOrders: {
    id: string;
    orderNumber: string;
    product: {
      title: string;
      image: string;
      categoryName: string;
    };
    totalAmount: number;
    currency: string;
    status: string;
    paymentStatus: string;
    createdAt: string | null;
  }[];
  recentReviews: {
    id: string;
    listingId: string;
    listingTitle: string;
    sellerId: string;
    rating: number;
    comment: string;
    createdAt: string | null;
  }[];
};

function getUserQuery(userId: string): Filter<Document> {
  const alternatives: Filter<Document>[] = [{ id: userId }];

  if (ObjectId.isValid(userId)) {
    alternatives.push({
      _id: new ObjectId(userId),
    });
  }

  return {
    $or: alternatives,
  };
}

function formatDate(value: unknown): string | null {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(String(value));

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

/* -------------------------------------------------------
   BUYER: DASHBOARD OVERVIEW
------------------------------------------------------- */

export async function getBuyerDashboardOverview(
  buyerId: string,
): Promise<BuyerDashboardResult> {
  const db = getDB();

  const usersCollection = db.collection(COLLECTIONS.USERS);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const reviewsCollection = db.collection(COLLECTIONS.REVIEWS);

  const buyer = await usersCollection.findOne(
    {
      ...getUserQuery(buyerId),
      role: "USER",
      isBanned: { $ne: true },
    },
    {
      projection: {
        name: 1,
        wishlist: 1,
      },
    },
  );

  if (!buyer) {
    throw new Error("Buyer account was not found");
  }

  const orderQuery = {
    buyerId,
    paymentStatus: "PAID",
  };

  const reviewQuery = {
    reviewerId: buyerId,
  };

  const [
    orderStatsResult,
    recentOrdersResult,
    totalReviews,
    recentReviewsResult,
  ] = await Promise.all([
    // All buyer order statistics are calculated on MongoDB.
    ordersCollection
      .aggregate<BuyerOrderStatsRow>([
        {
          $match: orderQuery,
        },
        {
          $group: {
            _id: null,

            totalOrders: {
              $sum: 1,
            },

            totalSpent: {
              $sum: {
                $ifNull: [
                  "$totalAmount",
                  {
                    $ifNull: ["$amount", 0],
                  },
                ],
              },
            },

            completedOrders: {
              $sum: {
                $cond: [
                  {
                    $eq: ["$status", "DELIVERED"],
                  },
                  1,
                  0,
                ],
              },
            },

            activeOrders: {
              $sum: {
                $cond: [
                  {
                    $in: ["$status", ["PLACED", "CONFIRMED", "SHIPPED"]],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray(),

    // Latest five successfully paid orders.
    ordersCollection
      .find(orderQuery, {
        projection: {
          orderNumber: 1,
          product: 1,
          totalAmount: 1,
          amount: 1,
          currency: 1,
          status: 1,
          paymentStatus: 1,
          createdAt: 1,
        },
      })
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray(),

    // Total reviews submitted by this buyer.
    reviewsCollection.countDocuments(reviewQuery),

    // Latest five reviews submitted by this buyer.
    reviewsCollection
      .find(reviewQuery, {
        projection: {
          listingId: 1,
          listingTitle: 1,
          sellerId: 1,
          rating: 1,
          comment: 1,
          createdAt: 1,
        },
      })
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray(),
  ]);

  const orderStats = orderStatsResult[0];

  const recentOrders = recentOrdersResult.map((order) => ({
    id: order._id.toString(),

    orderNumber: String(order.orderNumber || ""),

    product: {
      title: String(order.product?.title || "Marketplace Product"),
      image: String(order.product?.image || ""),
      categoryName: String(order.product?.categoryName || "Marketplace"),
    },

    totalAmount: Number(order.totalAmount ?? order.amount ?? 0),

    currency: String(order.currency || "BDT"),

    status: String(order.status || "CONFIRMED"),

    paymentStatus: String(order.paymentStatus || "PAID"),

    createdAt: formatDate(order.createdAt),
  }));

  const recentReviews = recentReviewsResult.map((review) => ({
    id: review._id.toString(),

    listingId: String(review.listingId || ""),

    listingTitle: String(review.listingTitle || "Marketplace Product"),

    sellerId: String(review.sellerId || ""),

    rating: Number(review.rating || 0),

    comment: String(review.comment || ""),

    createdAt: formatDate(review.createdAt),
  }));

  return {
    buyer: {
      name: String(buyer.name || "Shopper"),
    },

    stats: {
      totalOrders: Number(orderStats?.totalOrders || 0),

      totalSpent: Number(orderStats?.totalSpent || 0),

      activeOrders: Number(orderStats?.activeOrders || 0),

      completedOrders: Number(orderStats?.completedOrders || 0),

      wishlistCount: Array.isArray(buyer.wishlist) ? buyer.wishlist.length : 0,

      totalReviews,
    },

    recentOrders,

    recentReviews,
  };
}
