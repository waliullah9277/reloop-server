import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export async function getSellerDashboardStats(sellerId: string) {
  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);

  // Only successfully paid orders are considered real orders.
  const paidOrdersQuery = {
    sellerId,
    paymentStatus: "PAID",
  };

  const [
    totalListings,
    activeListings,
    pendingListings,
    soldListings,
    totalOrders,
    revenueResult,
    pendingShipments,
    recentOrderDocuments,
  ] = await Promise.all([
    // All seller listings.
    listingsCollection.countDocuments({
      sellerId,
    }),

    // Approved and currently available listings only.
    listingsCollection.countDocuments({
      sellerId,
      status: "APPROVED",
      availability: { $nin: ["RESERVED", "SOLD"] },
    }),

    // Waiting for admin approval.
    listingsCollection.countDocuments({
      sellerId,
      status: "PENDING",
    }),

    // Sold listings.
    listingsCollection.countDocuments({
      sellerId,
      $or: [{ availability: "SOLD" }, { status: "SOLD" }],
    }),

    // Total successfully paid orders.
    ordersCollection.countDocuments(paidOrdersQuery),

    // Calculate revenue from successfully paid, non-cancelled orders.
    ordersCollection
      .aggregate([
        {
          $match: {
            ...paidOrdersQuery,
            status: { $ne: "CANCELLED" },
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: {
              $sum: "$totalAmount",
            },
          },
        },
      ])
      .toArray(),

    // Orders waiting to be shipped.
    ordersCollection.countDocuments({
      ...paidOrdersQuery,
      status: {
        $in: ["PLACED", "CONFIRMED"],
      },
    }),

    // Latest five successfully paid customer orders.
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

  return {
    listings: {
      total: totalListings,
      active: activeListings,
      pending: pendingListings,
      sold: soldListings,
    },

    orders: {
      total: totalOrders,
      revenue: revenueResult[0]?.totalRevenue || 0,
      pendingShipments,
    },

    recentOrders,

    generatedAt: new Date().toISOString(),
  };
}
