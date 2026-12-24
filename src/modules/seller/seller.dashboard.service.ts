import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export async function getSellerDashboardStats(sellerId: string) {
  const db = getDB();

  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);

  const [
    totalListings,
    activeListings,
    pendingListings,
    soldListings,
    totalOrders,
    revenueResult,
    pendingShipments,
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

    ordersCollection.countDocuments({
      sellerId,
    }),

    // Calculate revenue from successfully paid orders.
    ordersCollection
      .aggregate([
        {
          $match: {
            sellerId,
            paymentStatus: "PAID",
            status: { $ne: "CANCELLED" },
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: "$totalAmount" },
          },
        },
      ])
      .toArray(),

    // Orders waiting to be shipped.
    ordersCollection.countDocuments({
      sellerId,
      status: { $in: ["PLACED", "CONFIRMED"] },
    }),
  ]);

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

    recentOrders: [],

    generatedAt: new Date().toISOString(),
  };
}
