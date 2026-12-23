import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export async function getSellerDashboardStats(sellerId: string) {
  const db = getDB();

  const [
    totalListings,
    activeListings,
    pendingListings,
    soldListings,
    totalOrders,
  ] = await Promise.all([
    db.collection(COLLECTIONS.LISTINGS).countDocuments({
      sellerId,
    }),
    db.collection(COLLECTIONS.LISTINGS).countDocuments({
      sellerId,
      status: "APPROVED",
    }),
    db.collection(COLLECTIONS.LISTINGS).countDocuments({
      sellerId,
      status: "PENDING",
    }),
    db.collection(COLLECTIONS.LISTINGS).countDocuments({
      sellerId,
      status: "SOLD",
    }),
    db.collection(COLLECTIONS.ORDERS).countDocuments({
      sellerId,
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
      revenue: 0,
      pendingShipments: 0,
    },
    recentOrders: [],
    generatedAt: new Date().toISOString(),
  };
}
