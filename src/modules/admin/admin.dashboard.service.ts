import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export async function getAdminDashboardStats() {
  const db = getDB();

  const users = db.collection(COLLECTIONS.USERS);
  const listings = db.collection(COLLECTIONS.LISTINGS);
  const orders = db.collection(COLLECTIONS.ORDERS);
  const categories = db.collection(COLLECTIONS.CATEGORIES);
  const reviews = db.collection(COLLECTIONS.REVIEWS);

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
    totalOrders,
    totalCategories,
    totalReviews,
  ] = await Promise.all([
    users.countDocuments({}),
    users.countDocuments({ role: "USER" }),
    users.countDocuments({ role: "SELLER" }),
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
    listings.countDocuments({}),
    listings.countDocuments({ status: "PENDING" }),
    listings.countDocuments({ status: "APPROVED" }),
    listings.countDocuments({ status: "REJECTED" }),
    orders.countDocuments({}),
    categories.countDocuments({}),
    reviews.countDocuments({}),
  ]);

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
    },
    orders: {
      total: totalOrders,
    },
    categories: {
      total: totalCategories,
    },
    reviews: {
      total: totalReviews,
    },
    generatedAt: new Date().toISOString(),
  };
}
