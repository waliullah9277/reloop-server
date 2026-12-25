import type { Document } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

const DHAKA_TIMEZONE = "Asia/Dhaka";
const MONTHS_TO_REPORT = 12;

function toNumber(value: unknown): number {
  const number = Number(value ?? 0);

  return Number.isFinite(number) ? number : 0;
}

function getDhakaYearMonth(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DHAKA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);

  const year = Number(parts.find((part) => part.type === "year")?.value);

  const month = Number(parts.find((part) => part.type === "month")?.value);

  return { year, month };
}

function getLast12Months(now: Date): string[] {
  const { year, month } = getDhakaYearMonth(now);

  return Array.from({ length: MONTHS_TO_REPORT }, (_, index) => {
    const date = new Date(
      Date.UTC(year, month - 1 - (MONTHS_TO_REPORT - 1 - index), 1),
    );

    const monthValue = String(date.getUTCMonth() + 1).padStart(2, "0");

    return `${date.getUTCFullYear()}-${monthValue}`;
  });
}

function getReportStartDate(now: Date): Date {
  const { year, month } = getDhakaYearMonth(now);

  // Dhaka begins a calendar day at UTC - 6 hours.
  return new Date(Date.UTC(year, month - MONTHS_TO_REPORT, 1, -6));
}

function getMonthlyExpression() {
  return {
    $dateToString: {
      format: "%Y-%m",
      date: "$reportDate",
      timezone: DHAKA_TIMEZONE,
    },
  };
}

function getZeroFilledListingTrends(
  rows: Record<string, unknown>[],
  monthKeys: string[],
) {
  const trendMap = new Map(rows.map((row) => [String(row.period), row]));

  return monthKeys.map((period) => {
    const row = trendMap.get(period);

    return {
      period,
      totalListings: toNumber(row?.totalListings),
      pendingListings: toNumber(row?.pendingListings),
      approvedListings: toNumber(row?.approvedListings),
      rejectedListings: toNumber(row?.rejectedListings),
      soldListings: toNumber(row?.soldListings),
    };
  });
}

function getZeroFilledOrderTrends(
  rows: Record<string, unknown>[],
  monthKeys: string[],
) {
  const trendMap = new Map(rows.map((row) => [String(row.period), row]));

  return monthKeys.map((period) => {
    const row = trendMap.get(period);

    return {
      period,
      totalOrders: toNumber(row?.totalOrders),
      paidOrders: toNumber(row?.paidOrders),
      deliveredOrders: toNumber(row?.deliveredOrders),
      cancelledOrders: toNumber(row?.cancelledOrders),
      refundedOrders: toNumber(row?.refundedOrders),
    };
  });
}

// ==========================================
// ADMIN DASHBOARD STATISTICS & ANALYTICS
// ==========================================

export async function getAdminDashboardStats() {
  const db = getDB();

  const users = db.collection(COLLECTIONS.USERS);
  const listings = db.collection(COLLECTIONS.LISTINGS);
  const orders = db.collection(COLLECTIONS.ORDERS);
  const categories = db.collection(COLLECTIONS.CATEGORIES);
  const reviews = db.collection(COLLECTIONS.REVIEWS);
  const payments = db.collection(COLLECTIONS.PAYMENTS);

  const now = new Date();
  const startDate = getReportStartDate(now);
  const monthKeys = getLast12Months(now);
  const monthlyExpression = getMonthlyExpression();

  // ==========================================
  // 1. LISTING ANALYTICS
  //
  // $lookup: category information
  // $project: reporting fields
  // $facet: monthly trends + popular categories
  // ==========================================

  const listingAnalyticsPipeline: Document[] = [
    {
      $addFields: {
        reportDate: {
          $convert: {
            input: "$createdAt",
            to: "date",
            onError: null,
            onNull: null,
          },
        },

        reportStatus: {
          $cond: [
            {
              $eq: [
                {
                  $toUpper: {
                    $ifNull: ["$availability", ""],
                  },
                },
                "SOLD",
              ],
            },
            "SOLD",
            {
              $toUpper: {
                $ifNull: ["$status", "UNKNOWN"],
              },
            },
          ],
        },

        categoryObjectId: {
          $convert: {
            input: "$categoryId",
            to: "objectId",
            onError: null,
            onNull: null,
          },
        },
      },
    },

    {
      $match: {
        reportDate: {
          $gte: startDate,
          $lte: now,
        },
        isRemoved: {
          $ne: true,
        },
      },
    },

    {
      $lookup: {
        from: COLLECTIONS.CATEGORIES,

        let: {
          categoryReference: "$categoryObjectId",
        },

        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$_id", "$$categoryReference"],
              },
            },
          },
          {
            $project: {
              _id: 0,
              name: 1,
            },
          },
        ],

        as: "categoryDetails",
      },
    },

    {
      $addFields: {
        reportCategory: {
          $ifNull: [
            {
              $arrayElemAt: ["$categoryDetails.name", 0],
            },
            {
              $ifNull: ["$categoryName", "Uncategorized"],
            },
          ],
        },
      },
    },

    {
      $project: {
        reportDate: 1,
        reportStatus: 1,
        reportCategory: 1,
      },
    },

    {
      $facet: {
        // Monthly listing trend
        monthly: [
          {
            $group: {
              _id: monthlyExpression,

              totalListings: {
                $sum: 1,
              },

              pendingListings: {
                $sum: {
                  $cond: [{ $eq: ["$reportStatus", "PENDING"] }, 1, 0],
                },
              },

              approvedListings: {
                $sum: {
                  $cond: [{ $eq: ["$reportStatus", "APPROVED"] }, 1, 0],
                },
              },

              rejectedListings: {
                $sum: {
                  $cond: [{ $eq: ["$reportStatus", "REJECTED"] }, 1, 0],
                },
              },

              soldListings: {
                $sum: {
                  $cond: [{ $eq: ["$reportStatus", "SOLD"] }, 1, 0],
                },
              },
            },
          },

          {
            $project: {
              _id: 0,
              period: "$_id",
              totalListings: 1,
              pendingListings: 1,
              approvedListings: 1,
              rejectedListings: 1,
              soldListings: 1,
            },
          },

          {
            $sort: {
              period: 1,
            },
          },
        ],

        // Popular categories by approved listing count
        popularCategories: [
          {
            $match: {
              reportStatus: "APPROVED",
            },
          },

          {
            $group: {
              _id: "$reportCategory",
              listings: {
                $sum: 1,
              },
            },
          },

          {
            $sort: {
              listings: -1,
              _id: 1,
            },
          },

          {
            $limit: 5,
          },

          {
            $project: {
              _id: 0,
              categoryName: "$_id",
              listings: 1,
            },
          },
        ],
      },
    },
  ];

  // ==========================================
  // 2. MONTHLY ORDER ANALYTICS
  // ==========================================

  const monthlyOrderPipeline: Document[] = [
    {
      $addFields: {
        reportDate: {
          $convert: {
            input: "$createdAt",
            to: "date",
            onError: null,
            onNull: null,
          },
        },

        reportStatus: {
          $toUpper: {
            $ifNull: ["$status", "UNKNOWN"],
          },
        },

        reportPaymentStatus: {
          $toUpper: {
            $ifNull: ["$paymentStatus", "UNKNOWN"],
          },
        },
      },
    },

    {
      $match: {
        reportDate: {
          $gte: startDate,
          $lte: now,
        },
      },
    },

    {
      $group: {
        _id: monthlyExpression,

        totalOrders: {
          $sum: 1,
        },

        paidOrders: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportPaymentStatus", "PAID"],
              },
              1,
              0,
            ],
          },
        },

        deliveredOrders: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportStatus", "DELIVERED"],
              },
              1,
              0,
            ],
          },
        },

        cancelledOrders: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportStatus", "CANCELLED"],
              },
              1,
              0,
            ],
          },
        },

        refundedOrders: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportPaymentStatus", "REFUNDED"],
              },
              1,
              0,
            ],
          },
        },
      },
    },

    {
      $project: {
        _id: 0,
        period: "$_id",
        totalOrders: 1,
        paidOrders: 1,
        deliveredOrders: 1,
        cancelledOrders: 1,
        refundedOrders: 1,
      },
    },

    {
      $sort: {
        period: 1,
      },
    },
  ];

  // ==========================================
  // 3. TOTAL REVENUE AGGREGATION
  // ==========================================

  const totalRevenuePipeline: Document[] = [
    {
      $match: {
        status: "PAID",
      },
    },

    {
      $addFields: {
        reportAmount: {
          $convert: {
            input: {
              $ifNull: ["$totalAmount", "$amount"],
            },
            to: "double",
            onError: 0,
            onNull: 0,
          },
        },
      },
    },

    {
      $group: {
        _id: null,

        totalRevenue: {
          $sum: "$reportAmount",
        },

        paidTransactions: {
          $sum: 1,
        },
      },
    },

    {
      $project: {
        _id: 0,
        totalRevenue: 1,
        paidTransactions: 1,
      },
    },
  ];

  // ==========================================
  // 4. EXECUTE DATABASE OPERATIONS
  // ==========================================

  const [
    totalUsers,
    totalBuyers,
    totalSellers,
    pendingSellers,
    approvedSellers,
    rejectedSellers,
    totalListings,
    pendingListings,
    approvedListings,
    rejectedListings,
    soldListings,
    totalOrders,
    totalCategories,
    totalReviews,
    revenueRows,
    listingAnalyticsRows,
    monthlyOrderRows,
  ] = await Promise.all([
    users.countDocuments({}),

    users.countDocuments({
      role: "USER",
    }),

    users.countDocuments({
      role: "SELLER",
    }),

    users.countDocuments({
      role: "SELLER",
      sellerStatus: "PENDING",
    }),

    users.countDocuments({
      role: "SELLER",
      sellerStatus: "APPROVED",
    }),

    users.countDocuments({
      role: "SELLER",
      sellerStatus: "REJECTED",
    }),

    listings.countDocuments({
      isRemoved: { $ne: true },
    }),

    listings.countDocuments({
      status: "PENDING",
      isRemoved: { $ne: true },
    }),

    listings.countDocuments({
      status: "APPROVED",
      availability: { $ne: "SOLD" },
      isRemoved: { $ne: true },
    }),

    listings.countDocuments({
      status: "REJECTED",
      isRemoved: { $ne: true },
    }),

    listings.countDocuments({
      $or: [{ availability: "SOLD" }, { status: "SOLD" }],
      isRemoved: { $ne: true },
    }),

    orders.countDocuments({}),

    categories.countDocuments({}),

    reviews.countDocuments({}),

    payments.aggregate<Record<string, unknown>>(totalRevenuePipeline).toArray(),

    listings.aggregate<Record<string, any>>(listingAnalyticsPipeline).toArray(),

    orders.aggregate<Record<string, unknown>>(monthlyOrderPipeline).toArray(),
  ]);

  // ==========================================
  // 5. PREPARE MONTHLY RESULTS
  // ==========================================

  const listingAnalytics = listingAnalyticsRows[0] || {
    monthly: [],
    popularCategories: [],
  };

  const monthlyListingTrends = getZeroFilledListingTrends(
    listingAnalytics.monthly || [],
    monthKeys,
  );

  const monthlyOrderTrends = getZeroFilledOrderTrends(
    monthlyOrderRows,
    monthKeys,
  );

  const revenue = revenueRows[0] || {
    totalRevenue: 0,
    paidTransactions: 0,
  };

  // ==========================================
  // 6. FINAL RESPONSE
  // ==========================================

  return {
    users: {
      total: totalUsers,
      buyers: totalBuyers,
      sellers: totalSellers,
    },

    sellers: {
      total: totalSellers,
      pending: pendingSellers,
      approved: approvedSellers,
      rejected: rejectedSellers,
    },

    listings: {
      total: totalListings,
      pending: pendingListings,
      approved: approvedListings,
      rejected: rejectedListings,
      sold: soldListings,
    },

    orders: {
      total: totalOrders,
    },

    revenue: {
      total: Number(toNumber(revenue.totalRevenue).toFixed(2)),
      paidTransactions: toNumber(revenue.paidTransactions),
      currency: "BDT",
    },

    categories: {
      total: totalCategories,
    },

    reviews: {
      total: totalReviews,
    },

    analytics: {
      range: "12m",
      timezone: DHAKA_TIMEZONE,
      startDate: startDate.toISOString(),
      endDate: now.toISOString(),

      monthlyListingTrends,
      monthlyOrderTrends,

      popularCategories: listingAnalytics.popularCategories || [],
    },

    generatedAt: now.toISOString(),
  };
}
