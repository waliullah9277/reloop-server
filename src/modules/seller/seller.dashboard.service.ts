import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const MONTH_COUNT = 6;

function getLastSixMonthPeriods(now: Date) {
  const dhakaNow = new Date(now.getTime() + DHAKA_OFFSET_MS);

  return Array.from({ length: MONTH_COUNT }, (_, index) => {
    const monthDate = new Date(
      Date.UTC(
        dhakaNow.getUTCFullYear(),
        dhakaNow.getUTCMonth() - (MONTH_COUNT - 1 - index),
        1,
      ),
    );

    const year = monthDate.getUTCFullYear();
    const month = String(monthDate.getUTCMonth() + 1).padStart(2, "0");

    return {
      period: `${year}-${month}`,
      label: monthDate.toLocaleDateString("en-US", {
        month: "short",
        timeZone: "UTC",
      }),
      revenue: 0,
      orders: 0,
    };
  });
}

function getSixMonthStartDate(period: string) {
  const [year, month] = period.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, 1) - DHAKA_OFFSET_MS);
}

const earningDateExpression = {
  $convert: {
    input: {
      $ifNull: ["$paidAt", "$createdAt"],
    },
    to: "date",
    onError: null,
    onNull: null,
  },
};

const earningAmountExpression = {
  $convert: {
    input: {
      $ifNull: ["$totalAmount", "$amount"],
    },
    to: "double",
    onError: 0,
    onNull: 0,
  },
};

// ==========================================
// SELLER DASHBOARD STATS
// ==========================================

export async function getSellerDashboardStats(sellerId: string) {
  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);

  const paidOrdersQuery = {
    sellerId,
    paymentStatus: "PAID",
  };

  const earningOrdersQuery = {
    ...paidOrdersQuery,
    status: { $ne: "CANCELLED" },
  };

  const now = new Date();

  const monthlyPeriods = getLastSixMonthPeriods(now);

  const startDate = getSixMonthStartDate(monthlyPeriods[0].period);

  // ==========================================
  // MONTHLY REVENUE PIPELINE
  // ==========================================

  const monthlyTrendPipeline = [
    {
      $match: earningOrdersQuery,
    },
    {
      $addFields: {
        earningDate: earningDateExpression,
        earningAmount: earningAmountExpression,
      },
    },
    {
      $match: {
        earningDate: {
          $gte: startDate,
          $lte: now,
        },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: {
            format: "%Y-%m",
            date: "$earningDate",
            timezone: "Asia/Dhaka",
          },
        },
        revenue: {
          $sum: "$earningAmount",
        },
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
  // LIFETIME REVENUE PIPELINE
  // ==========================================

  const lifetimeRevenuePipeline = [
    {
      $match: earningOrdersQuery,
    },
    {
      $addFields: {
        earningAmount: earningAmountExpression,
      },
    },
    {
      $group: {
        _id: null,
        totalRevenue: {
          $sum: "$earningAmount",
        },
        totalOrders: {
          $sum: 1,
        },
      },
    },
  ];

  // ==========================================
  // ORDER STATUS PIPELINE
  // ==========================================

  const orderStatusPipeline = [
    {
      $match: paidOrdersQuery,
    },
    {
      $group: {
        _id: {
          $ifNull: ["$status", "UNKNOWN"],
        },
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
  // TOP PRODUCTS PIPELINE
  // ==========================================

  const topProductsPipeline = [
    {
      $match: earningOrdersQuery,
    },
    {
      $group: {
        _id: {
          $ifNull: ["$product.title", "Unknown Product"],
        },
        orders: {
          $sum: 1,
        },
        revenue: {
          $sum: earningAmountExpression,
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
  // DATABASE QUERIES
  // ==========================================

  const [
    totalListings,
    activeListings,
    pendingListings,
    soldListings,
    totalOrders,
    revenueResult,
    monthlyTrendRows,
    orderStatusRows,
    topProductRows,
    pendingShipments,
    recentOrderDocuments,
  ] = await Promise.all([
    // 1. Total listings
    listingsCollection.countDocuments({
      sellerId,
    }),

    // 2. Active listings
    listingsCollection.countDocuments({
      sellerId,
      status: "APPROVED",
      availability: {
        $nin: ["RESERVED", "SOLD"],
      },
      isRemoved: {
        $ne: true,
      },
    }),

    // 3. Pending approval listings
    listingsCollection.countDocuments({
      sellerId,
      status: "PENDING",
      isRemoved: {
        $ne: true,
      },
    }),

    // 4. Sold listings
    listingsCollection.countDocuments({
      sellerId,
      $or: [{ availability: "SOLD" }, { status: "SOLD" }],
    }),

    // 5. Total orders (including other payment statuses)
    ordersCollection.countDocuments({
      sellerId,
    }),

    // 6. Lifetime revenue
    ordersCollection.aggregate(lifetimeRevenuePipeline).toArray(),

    // 7. Monthly revenue
    ordersCollection.aggregate(monthlyTrendPipeline).toArray(),

    // 8. Order status breakdown
    ordersCollection.aggregate(orderStatusPipeline).toArray(),

    // 9. Top five products
    ordersCollection.aggregate(topProductsPipeline).toArray(),

    // 10. Pending shipments
    ordersCollection.countDocuments({
      ...paidOrdersQuery,
      status: {
        $in: ["PLACED", "CONFIRMED"],
      },
    }),

    // 11. Recent paid orders
    ordersCollection
      .find(paidOrdersQuery, {
        projection: {
          orderNumber: 1,
          buyerName: 1,
          deliveryInfo: 1,
          product: 1,
          totalAmount: 1,
          currency: 1,
          status: 1,
          createdAt: 1,
        },
      })
      .sort({
        createdAt: -1,
      })
      .limit(5)
      .toArray(),
  ]);

  // ==========================================
  // RECENT ORDERS
  // ==========================================

  const recentOrders = recentOrderDocuments.map((order) => ({
    id: order._id.toString(),

    orderNumber: String(order.orderNumber || ""),

    buyerName: String(
      order.buyerName || order.deliveryInfo?.fullName || "ReLoop Buyer",
    ),

    product: {
      title: String(order.product?.title || "Product"),
      image: String(order.product?.image || ""),
    },

    totalAmount: Number(order.totalAmount || order.amount || 0),

    currency: String(order.currency || "BDT"),

    status: String(order.status || "CONFIRMED"),

    createdAt:
      order.createdAt instanceof Date
        ? order.createdAt.toISOString()
        : String(order.createdAt || ""),
  }));

  // ==========================================
  // LIFETIME EARNINGS
  // ==========================================

  const lifetimeRevenue = Number(revenueResult[0]?.totalRevenue || 0);

  const lifetimeOrderCount = Number(revenueResult[0]?.totalOrders || 0);

  // ==========================================
  // MONTHLY REVENUE TREND
  // ==========================================

  const monthlyTrendMap = new Map(
    monthlyPeriods.map((item) => [item.period, { ...item }]),
  );

  for (const row of monthlyTrendRows) {
    const period = String(row._id || "");
    const existing = monthlyTrendMap.get(period);

    if (!existing) {
      continue;
    }

    existing.revenue = Number(row.revenue || 0);
    existing.orders = Number(row.orders || 0);
  }

  const monthlyTrend = Array.from(monthlyTrendMap.values());

  const lastSixMonthRevenue = monthlyTrend.reduce(
    (sum, item) => sum + item.revenue,
    0,
  );

  const lastSixMonthOrders = monthlyTrend.reduce(
    (sum, item) => sum + item.orders,
    0,
  );

  // ==========================================
  // ORDER STATUS DISTRIBUTION
  // ==========================================

  const orderStatusBreakdown = orderStatusRows.map((row) => ({
    status: String(row._id || "UNKNOWN").toUpperCase(),
    total: Number(row.total || 0),
  }));

  // ==========================================
  // TOP PRODUCTS
  // ==========================================

  const topProducts = topProductRows.map((row) => ({
    title: String(row._id || "Unknown Product"),
    orders: Number(row.orders || 0),
    revenue: Number(row.revenue || 0),
  }));

  // ==========================================
  // RESPONSE
  // ==========================================

  return {
    listings: {
      total: totalListings,
      active: activeListings,
      pending: pendingListings,
      sold: soldListings,
    },

    orders: {
      total: totalOrders,
      revenue: lifetimeRevenue,
      pendingShipments,
    },

    earnings: {
      currency: "BDT",

      lifetimeRevenue: Number(lifetimeRevenue.toFixed(2)),

      lifetimeOrders: lifetimeOrderCount,

      lastSixMonthRevenue: Number(lastSixMonthRevenue.toFixed(2)),

      lastSixMonthOrders,

      monthlyTrend,

      orderStatusBreakdown,

      topProducts,
    },

    recentOrders,

    generatedAt: now.toISOString(),
  };
}
