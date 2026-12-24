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
  const paymentsCollectionExists = await db
    .listCollections({ name: COLLECTIONS.PAYMENTS }, { nameOnly: true })
    .hasNext();

  if (!paymentsCollectionExists) {
    await db.createCollection(COLLECTIONS.PAYMENTS);
  }

  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);
  const paymentIndexes = await paymentsCollection.listIndexes().toArray();

  // A pending payment attempt has no orderId yet. The old unique index
  // treated every missing orderId as null and rejected the next attempt.
  for (const index of paymentIndexes) {
    const indexKey = index.key as Record<string, unknown>;

    const oldOrderIdIndex =
      index.name !== "_id_" &&
      Object.keys(indexKey).length === 1 &&
      indexKey.orderId === 1 &&
      index.unique === true &&
      !index.partialFilterExpression;

    if (oldOrderIdIndex && index.name) {
      await paymentsCollection.dropIndex(index.name);
    }
  }

  // Only actual string orderIds must be unique.
  await paymentsCollection.createIndex(
    { orderId: 1 },
    {
      name: "orderId_unique_string",
      unique: true,
      partialFilterExpression: {
        orderId: { $type: "string" },
      },
    },
  );

  // Prevent duplicate Stripe Checkout Sessions.
  await paymentsCollection.createIndex(
    { stripeCheckoutSessionId: 1 },
    {
      name: "stripe_checkout_session_unique",
      unique: true,
      partialFilterExpression: {
        stripeCheckoutSessionId: { $type: "string" },
      },
    },
  );

  // Every completed payment must have a unique transaction ID.
  await paymentsCollection.createIndex(
    { transactionId: 1 },
    {
      name: "payment_transaction_unique",
      unique: true,
      partialFilterExpression: {
        transactionId: { $type: "string" },
      },
    },
  );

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
