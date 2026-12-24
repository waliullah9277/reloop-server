import type { Document } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export type AdminReportRange = "7d" | "30d" | "90d" | "12m";

export class AdminReportsServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "AdminReportsServiceError";
    this.statusCode = statusCode;
  }
}

// ==========================================
// HELPERS
// ==========================================

function getReportRange(value: unknown): AdminReportRange {
  const range = String(value || "30d").toLowerCase();

  const allowedRanges: AdminReportRange[] = ["7d", "30d", "90d", "12m"];

  if (!allowedRanges.includes(range as AdminReportRange)) {
    throw new AdminReportsServiceError("Invalid report date range");
  }

  return range as AdminReportRange;
}

function getStartDate(range: AdminReportRange, now: Date) {
  const startDate = new Date(now);

  if (range === "12m") {
    startDate.setFullYear(startDate.getFullYear() - 1);
    return startDate;
  }

  const days = Number(range.replace("d", ""));

  startDate.setDate(startDate.getDate() - days + 1);

  return startDate;
}

function getPeriodFormat(range: AdminReportRange) {
  return range === "12m" ? "%Y-%m" : "%Y-%m-%d";
}

function getPeriodExpression(periodFormat: string) {
  return {
    $dateToString: {
      format: periodFormat,
      date: "$reportDate",
      timezone: "Asia/Dhaka",
    },
  };
}

function toNumber(value: unknown) {
  const number = Number(value || 0);

  return Number.isFinite(number) ? number : 0;
}

// ==========================================
// COMMON AGGREGATION EXPRESSIONS
// ==========================================

const reportDateExpression = {
  $convert: {
    input: {
      $ifNull: ["$paidAt", "$createdAt"],
    },
    to: "date",
    onError: null,
    onNull: null,
  },
};

const reportAmountExpression = {
  $convert: {
    input: {
      $ifNull: ["$totalAmount", "$amount"],
    },
    to: "double",
    onError: 0,
    onNull: 0,
  },
};

const listingViewsExpression = {
  $convert: {
    input: {
      $ifNull: ["$views", 0],
    },
    to: "double",
    onError: 0,
    onNull: 0,
  },
};

// ==========================================
// ADMIN: REPORTS & ANALYTICS
// ==========================================

export async function getAdminReports(rangeValue: unknown) {
  const range = getReportRange(rangeValue);

  const db = getDB();

  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const applicationsCollection = db.collection(COLLECTIONS.SELLER_APPLICATIONS);

  const now = new Date();

  const startDate = getStartDate(range, now);

  const periodFormat = getPeriodFormat(range);

  const commonPeriodExpression = getPeriodExpression(periodFormat);

  // ==========================================
  // 1. REVENUE AND PAYMENT TREND
  // ==========================================

  const revenuePipeline: Document[] = [
    {
      $match: {
        status: "PAID",
      },
    },
    {
      $addFields: {
        reportDate: reportDateExpression,
        reportAmount: reportAmountExpression,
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
        _id: commonPeriodExpression,
        revenue: {
          $sum: "$reportAmount",
        },
        transactions: {
          $sum: 1,
        },
      },
    },
    {
      $sort: {
        _id: 1,
      },
    },
  ];

  // ==========================================
  // 2. PAID ORDER TREND
  // ==========================================

  const orderTrendPipeline: Document[] = [
    {
      $match: {
        paymentStatus: "PAID",
      },
    },
    {
      $addFields: {
        reportDate: reportDateExpression,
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
        _id: commonPeriodExpression,
        orders: {
          $sum: 1,
        },
      },
    },
    {
      $sort: {
        _id: 1,
      },
    },
  ];

  // ==========================================
  // 3. TOP SELLING CATEGORIES
  // Ranked by successful sales revenue.
  // ==========================================

  const topCategoriesPipeline: Document[] = [
    {
      $match: {
        paymentStatus: "PAID",
      },
    },
    {
      $addFields: {
        reportDate: reportDateExpression,
        reportAmount: reportAmountExpression,
        reportCategory: {
          $ifNull: ["$product.categoryName", "Uncategorized"],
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
        _id: "$reportCategory",
        orders: {
          $sum: 1,
        },
        revenue: {
          $sum: "$reportAmount",
        },
      },
    },
    {
      $sort: {
        revenue: -1,
      },
    },
    {
      $limit: 5,
    },
  ];

  // ==========================================
  // 4. TOP SELLERS
  // ==========================================

  const topSellersPipeline: Document[] = [
    {
      $match: {
        paymentStatus: "PAID",
      },
    },
    {
      $addFields: {
        reportDate: reportDateExpression,
        reportAmount: reportAmountExpression,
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
        _id: {
          $ifNull: ["$sellerId", "UNKNOWN"],
        },
        sellerName: {
          $first: {
            $ifNull: ["$sellerName", "Unknown Seller"],
          },
        },
        orders: {
          $sum: 1,
        },
        revenue: {
          $sum: "$reportAmount",
        },
      },
    },
    {
      $sort: {
        revenue: -1,
      },
    },
    {
      $limit: 5,
    },
  ];

  // ==========================================
  // 5. LISTING STATUS DISTRIBUTION
  // ==========================================

  const listingStatusPipeline: Document[] = [
    {
      $addFields: {
        reportStatus: {
          $cond: [
            {
              $eq: ["$isRemoved", true],
            },
            "REMOVED",
            {
              $toUpper: {
                $ifNull: ["$status", "UNKNOWN"],
              },
            },
          ],
        },
      },
    },
    {
      $group: {
        _id: "$reportStatus",
        total: {
          $sum: 1,
        },
      },
    },
    {
      $sort: {
        total: -1,
      },
    },
  ];

  // ==========================================
  // 6. POPULAR CATEGORIES
  // Ranked by approved listing count and views.
  // ==========================================

  const popularCategoriesPipeline: Document[] = [
    {
      $match: {
        status: "APPROVED",
        isRemoved: {
          $ne: true,
        },
      },
    },
    {
      $addFields: {
        reportCategory: {
          $ifNull: ["$categoryName", "Uncategorized"],
        },
        reportViews: listingViewsExpression,
      },
    },
    {
      $group: {
        _id: "$reportCategory",
        listings: {
          $sum: 1,
        },
        totalViews: {
          $sum: "$reportViews",
        },
      },
    },
    {
      $sort: {
        totalViews: -1,
        listings: -1,
      },
    },
    {
      $limit: 5,
    },
  ];

  // ==========================================
  // 7. SELLER APPLICATION SUMMARY
  // ==========================================

  const applicationSummaryPipeline: Document[] = [
    {
      $addFields: {
        reportStatus: {
          $toUpper: {
            $ifNull: ["$status", "PENDING"],
          },
        },
      },
    },
    {
      $group: {
        _id: "$reportStatus",
        total: {
          $sum: 1,
        },
      },
    },
    {
      $sort: {
        total: -1,
      },
    },
  ];

  // ==========================================
  // 8. SELLER APPLICATION TREND
  // Group by application creation date.
  // ==========================================

  const applicationTrendPipeline: Document[] = [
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
            $ifNull: ["$status", "PENDING"],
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
        _id: commonPeriodExpression,
        applications: {
          $sum: 1,
        },
        pending: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportStatus", "PENDING"],
              },
              1,
              0,
            ],
          },
        },
        approved: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportStatus", "APPROVED"],
              },
              1,
              0,
            ],
          },
        },
        rejected: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportStatus", "REJECTED"],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    {
      $sort: {
        _id: 1,
      },
    },
  ];

  // ==========================================
  // 9. APPLICATION REVIEW TREND
  // Group approved and rejected applications
  // by their review date.
  // ==========================================

  const applicationReviewTrendPipeline: Document[] = [
    {
      $addFields: {
        reportDate: {
          $convert: {
            input: "$reviewedAt",
            to: "date",
            onError: null,
            onNull: null,
          },
        },
        reportStatus: {
          $toUpper: {
            $ifNull: ["$status", "PENDING"],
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
        reportStatus: {
          $in: ["APPROVED", "REJECTED"],
        },
      },
    },
    {
      $group: {
        _id: commonPeriodExpression,
        approved: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportStatus", "APPROVED"],
              },
              1,
              0,
            ],
          },
        },
        rejected: {
          $sum: {
            $cond: [
              {
                $eq: ["$reportStatus", "REJECTED"],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    {
      $sort: {
        _id: 1,
      },
    },
  ];

  // ==========================================
  // EXECUTE ALL AGGREGATIONS
  // ==========================================

  const [
    revenueRows,
    orderRows,
    categoryRows,
    sellerRows,
    listingStatusRows,
    popularCategoryRows,
    applicationSummaryRows,
    applicationTrendRows,
    applicationReviewTrendRows,
  ] = await Promise.all([
    paymentsCollection
      .aggregate<Record<string, any>>(revenuePipeline)
      .toArray(),

    ordersCollection
      .aggregate<Record<string, any>>(orderTrendPipeline)
      .toArray(),

    ordersCollection
      .aggregate<Record<string, any>>(topCategoriesPipeline)
      .toArray(),

    ordersCollection
      .aggregate<Record<string, any>>(topSellersPipeline)
      .toArray(),

    listingsCollection
      .aggregate<Record<string, any>>(listingStatusPipeline)
      .toArray(),

    listingsCollection
      .aggregate<Record<string, any>>(popularCategoriesPipeline)
      .toArray(),

    applicationsCollection
      .aggregate<Record<string, any>>(applicationSummaryPipeline)
      .toArray(),

    applicationsCollection
      .aggregate<Record<string, any>>(applicationTrendPipeline)
      .toArray(),

    applicationsCollection
      .aggregate<Record<string, any>>(applicationReviewTrendPipeline)
      .toArray(),
  ]);

  // ==========================================
  // 10. MERGE REVENUE AND ORDER TRENDS
  // ==========================================

  const trendMap = new Map<
    string,
    {
      period: string;
      revenue: number;
      transactions: number;
      orders: number;
    }
  >();

  for (const row of revenueRows) {
    const period = String(row._id);

    trendMap.set(period, {
      period,
      revenue: toNumber(row.revenue),
      transactions: toNumber(row.transactions),
      orders: 0,
    });
  }

  for (const row of orderRows) {
    const period = String(row._id);

    const existing = trendMap.get(period);

    if (existing) {
      existing.orders = toNumber(row.orders);
    } else {
      trendMap.set(period, {
        period,
        revenue: 0,
        transactions: 0,
        orders: toNumber(row.orders),
      });
    }
  }

  const trends = Array.from(trendMap.values()).sort((a, b) =>
    a.period.localeCompare(b.period),
  );

  // ==========================================
  // 11. REVENUE SUMMARY
  // ==========================================

  const totalRevenue = trends.reduce((sum, item) => sum + item.revenue, 0);

  const totalTransactions = trends.reduce(
    (sum, item) => sum + item.transactions,
    0,
  );

  const totalOrders = trends.reduce((sum, item) => sum + item.orders, 0);

  const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  // ==========================================
  // 12. APPLICATION SUMMARY
  // ==========================================

  const applicationSummary = {
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  };

  for (const row of applicationSummaryRows) {
    const status = String(row._id || "").toUpperCase();
    const total = toNumber(row.total);

    applicationSummary.total += total;

    if (status === "PENDING") {
      applicationSummary.pending += total;
    } else if (status === "APPROVED") {
      applicationSummary.approved += total;
    } else if (status === "REJECTED") {
      applicationSummary.rejected += total;
    }
  }

  // ==========================================
  // 13. APPLICATION CREATION TRENDS
  // ==========================================

  const applicationTrendMap = new Map<
    string,
    {
      period: string;
      applications: number;
      pending: number;
      approved: number;
      rejected: number;
      reviewedApproved: number;
      reviewedRejected: number;
    }
  >();

  for (const row of applicationTrendRows) {
    const period = String(row._id);

    applicationTrendMap.set(period, {
      period,
      applications: toNumber(row.applications),
      pending: toNumber(row.pending),
      approved: toNumber(row.approved),
      rejected: toNumber(row.rejected),
      reviewedApproved: 0,
      reviewedRejected: 0,
    });
  }

  for (const row of applicationReviewTrendRows) {
    const period = String(row._id);

    const existing = applicationTrendMap.get(period);

    if (existing) {
      existing.reviewedApproved = toNumber(row.approved);
      existing.reviewedRejected = toNumber(row.rejected);
    } else {
      applicationTrendMap.set(period, {
        period,
        applications: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        reviewedApproved: toNumber(row.approved),
        reviewedRejected: toNumber(row.rejected),
      });
    }
  }

  const applicationTrends = Array.from(applicationTrendMap.values()).sort(
    (a, b) => a.period.localeCompare(b.period),
  );

  // ==========================================
  // 14. FINAL RESPONSE
  // ==========================================

  return {
    range,

    period: {
      startDate: startDate.toISOString(),
      endDate: now.toISOString(),
    },

    summary: {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalOrders,
      totalTransactions,
      averageOrderValue: Number(averageOrderValue.toFixed(2)),
      currency: "BDT",
    },

    // Existing analytics
    trends,

    topCategories: categoryRows.map((item) => ({
      categoryName: String(item._id || "Uncategorized"),
      orders: toNumber(item.orders),
      revenue: toNumber(item.revenue),
    })),

    topSellers: sellerRows.map((item) => ({
      sellerId: String(item._id || ""),
      sellerName: String(item.sellerName || "Unknown Seller"),
      orders: toNumber(item.orders),
      revenue: toNumber(item.revenue),
    })),

    // New analytics
    listingStatusBreakdown: listingStatusRows.map((item) => ({
      status: String(item._id || "UNKNOWN").toUpperCase(),
      total: toNumber(item.total),
    })),

    popularCategories: popularCategoryRows.map((item) => ({
      categoryName: String(item._id || "Uncategorized"),
      listings: toNumber(item.listings),
      totalViews: toNumber(item.totalViews),
    })),

    sellerApplications: applicationSummary,

    sellerApplicationTrends: applicationTrends,

    generatedAt: now.toISOString(),
  };
}
