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

/* -------------------------------------------------------
   ADMIN: REPORTS & ANALYTICS
------------------------------------------------------- */

export async function getAdminReports(rangeValue: unknown) {
  const range = getReportRange(rangeValue);

  const db = getDB();

  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);

  const now = new Date();
  const startDate = getStartDate(range, now);

  const periodFormat = getPeriodFormat(range);

  const commonPeriodExpression = {
    $dateToString: {
      format: periodFormat,
      date: "$reportDate",
      timezone: "Asia/Dhaka",
    },
  };

  // ==========================================
  // REVENUE AND PAYMENT TREND
  // Revenue is calculated from successfully paid payments only.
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
  // PAID ORDER TREND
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
  // TOP SELLING CATEGORIES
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
  // TOP SELLERS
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
  // EXECUTE REPORT AGGREGATIONS
  // ==========================================

  const [revenueRows, orderRows, categoryRows, sellerRows] = await Promise.all([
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
  ]);

  // ==========================================
  // MERGE REVENUE AND ORDER TREND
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
      revenue: Number(row.revenue || 0),
      transactions: Number(row.transactions || 0),
      orders: 0,
    });
  }

  for (const row of orderRows) {
    const period = String(row._id);

    const existing = trendMap.get(period);

    if (existing) {
      existing.orders = Number(row.orders || 0);
    } else {
      trendMap.set(period, {
        period,
        revenue: 0,
        transactions: 0,
        orders: Number(row.orders || 0),
      });
    }
  }

  const trends = Array.from(trendMap.values()).sort((a, b) =>
    a.period.localeCompare(b.period),
  );

  // ==========================================
  // SUMMARY
  // ==========================================

  const totalRevenue = trends.reduce((sum, item) => sum + item.revenue, 0);

  const totalTransactions = trends.reduce(
    (sum, item) => sum + item.transactions,
    0,
  );

  const totalOrders = trends.reduce((sum, item) => sum + item.orders, 0);

  const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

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

    trends,

    topCategories: categoryRows.map((item) => ({
      categoryName: String(item._id || "Uncategorized"),
      orders: Number(item.orders || 0),
      revenue: Number(item.revenue || 0),
    })),

    topSellers: sellerRows.map((item) => ({
      sellerId: String(item._id || ""),
      sellerName: String(item.sellerName || "Unknown Seller"),
      orders: Number(item.orders || 0),
      revenue: Number(item.revenue || 0),
    })),

    generatedAt: now.toISOString(),
  };
}
