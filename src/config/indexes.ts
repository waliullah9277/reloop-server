import { getDB } from "./db.js";
import { COLLECTIONS } from "./collections.js";

export async function initializeIndexes() {
  const db = getDB();

  // Users
  await db
    .collection(COLLECTIONS.USERS)
    .createIndexes([{ key: { email: 1 }, unique: true }, { key: { role: 1 } }]);

  // Categories
  await db
    .collection(COLLECTIONS.CATEGORIES)
    .createIndexes([{ key: { slug: 1 }, unique: true }]);

  // Listings
  await db
    .collection(COLLECTIONS.LISTINGS)
    .createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { sellerId: 1, status: 1 } },
      { key: { categoryId: 1, status: 1 } },
      { key: { status: 1, createdAt: -1 } },
      { key: { price: 1 } },
    ]);

  // Orders
  await db
    .collection(COLLECTIONS.ORDERS)
    .createIndexes([
      { key: { buyerId: 1, createdAt: -1 } },
      { key: { sellerId: 1, createdAt: -1 } },
      { key: { status: 1 } },
    ]);

  // Payments
  await db
    .collection(COLLECTIONS.PAYMENTS)
    .createIndexes([{ key: { orderId: 1 }, unique: true }]);

  // Reviews
  await db
    .collection(COLLECTIONS.REVIEWS)
    .createIndexes([
      { key: { listingId: 1, createdAt: -1 } },
      { key: { listingId: 1, reviewerId: 1 }, unique: true },
    ]);

  // Seller Applications
  await db
    .collection(COLLECTIONS.SELLER_APPLICATIONS)
    .createIndexes([
      { key: { userId: 1 }, unique: true },
      { key: { status: 1, createdAt: -1 } },
    ]);

  // Notifications
  await db
    .collection(COLLECTIONS.NOTIFICATIONS)
    .createIndexes([{ key: { userId: 1, read: 1, createdAt: -1 } }]);

  console.log("Database indexes initialized successfully!");
}
