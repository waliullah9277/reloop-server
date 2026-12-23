import { ObjectId, type Filter, type Document } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export class OrderServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "OrderServiceError";
    this.statusCode = statusCode;
  }
}

type DeliveryInfo = {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  postalCode?: string;
  note?: string;
};

type CreateOrderInput = {
  listingId: string;
  deliveryInfo: DeliveryInfo;
};

function getUserQuery(userId: string): Filter<Document> {
  const alternatives: Filter<Document>[] = [{ id: userId }];

  if (ObjectId.isValid(userId)) {
    alternatives.push({ _id: new ObjectId(userId) });
  }

  return { $or: alternatives };
}

function validateDeliveryInfo(info: DeliveryInfo) {
  if (!info || typeof info !== "object") {
    throw new OrderServiceError("Delivery information is required");
  }

  const fullName = String(info.fullName || "").trim();
  const phone = String(info.phone || "").trim();
  const address = String(info.address || "").trim();
  const city = String(info.city || "").trim();

  if (!fullName || !phone || !address || !city) {
    throw new OrderServiceError(
      "Full name, phone, address and city are required",
    );
  }

  if (fullName.length > 100 || phone.length > 20) {
    throw new OrderServiceError("Invalid delivery information");
  }

  if (address.length > 500 || city.length > 100) {
    throw new OrderServiceError("Delivery address is too long");
  }

  return {
    fullName,
    phone,
    address,
    city,
    postalCode: String(info.postalCode || "")
      .trim()
      .slice(0, 20),
    note: String(info.note || "")
      .trim()
      .slice(0, 500),
  };
}

export async function createOrder(buyerId: string, input: CreateOrderInput) {
  const db = getDB();

  if (!input || !ObjectId.isValid(input.listingId)) {
    throw new OrderServiceError("Invalid product ID");
  }

  const deliveryInfo = validateDeliveryInfo(input.deliveryInfo);

  const usersCollection = db.collection(COLLECTIONS.USERS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const categoriesCollection = db.collection(COLLECTIONS.CATEGORIES);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);

  const buyer = await usersCollection.findOne({
    ...getUserQuery(buyerId),
    isBanned: { $ne: true },
  });

  if (!buyer) {
    throw new OrderServiceError("Buyer account was not found", 404);
  }

  const listingId = new ObjectId(input.listingId);

  const listing = await listingsCollection.findOne({
    _id: listingId,
    status: "APPROVED",
    availability: { $nin: ["RESERVED", "SOLD"] },
  });

  if (!listing) {
    throw new OrderServiceError(
      "This product is not available for purchase",
      404,
    );
  }

  if (String(listing.sellerId) === buyerId) {
    throw new OrderServiceError("You cannot order your own product");
  }

  if (!ObjectId.isValid(String(listing.categoryId))) {
    throw new OrderServiceError("Product category is invalid", 409);
  }

  const category = await categoriesCollection.findOne({
    _id: new ObjectId(String(listing.categoryId)),
    isActive: true,
  });

  if (!category) {
    throw new OrderServiceError(
      "This product category is no longer available",
      409,
    );
  }

  const seller = await usersCollection.findOne({
    ...getUserQuery(String(listing.sellerId)),
    role: "SELLER",
    sellerStatus: "APPROVED",
    isBanned: { $ne: true },
  });

  if (!seller) {
    throw new OrderServiceError("This seller is currently unavailable", 409);
  }

  const price = Number(listing.price);

  if (!Number.isFinite(price) || price <= 0) {
    throw new OrderServiceError("Product price is invalid", 409);
  }

  const now = new Date();

  // Atomically reserve the product to prevent duplicate orders.
  const reservation = await listingsCollection.updateOne(
    {
      _id: listingId,
      status: "APPROVED",
      availability: { $nin: ["RESERVED", "SOLD"] },
    },
    {
      $set: {
        availability: "RESERVED",
        updatedAt: now,
      },
    },
  );

  if (reservation.matchedCount === 0) {
    throw new OrderServiceError(
      "Sorry, this product has already been ordered",
      409,
    );
  }

  const orderNumber = `RL-${Date.now()}-${listingId
    .toString()
    .slice(-5)
    .toUpperCase()}`;

  const order = {
    orderNumber,
    buyerId,
    buyerName: buyer.name || deliveryInfo.fullName,
    buyerEmail: buyer.email || "",
    sellerId: String(listing.sellerId),
    sellerName: seller.businessName || seller.name || "ReLoop Seller",

    listingId: listingId.toString(),

    product: {
      title: listing.title,
      image: listing.images?.[0]?.displayUrl || listing.images?.[0]?.url || "",
      condition: listing.condition,
      categoryName: listing.categoryName || category.name,
      location: listing.location || "",
    },

    quantity: 1,
    unitPrice: price,
    totalAmount: price,
    currency: listing.currency || "BDT",

    deliveryInfo,

    paymentMethod: "COD",
    paymentStatus: "PENDING",
    status: "PLACED",

    createdAt: now,
    updatedAt: now,
  };

  try {
    const result = await ordersCollection.insertOne(order);

    return {
      id: result.insertedId.toString(),
      ...order,
    };
  } catch (error) {
    await listingsCollection.updateOne(
      {
        _id: listingId,
        availability: "RESERVED",
      },
      {
        $set: {
          availability: "AVAILABLE",
          updatedAt: new Date(),
        },
      },
    );

    throw error;
  }
}

export async function getMyOrders(
  buyerId: string,
  pageValue: unknown = 1,
  limitValue: unknown = 10,
) {
  const db = getDB();

  const requestedPage = Number(pageValue) || 1;
  const requestedLimit = Number(limitValue) || 10;

  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const limit =
    Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, 50)
      : 10;

  const query = { buyerId };

  const [orders, total] = await Promise.all([
    db
      .collection(COLLECTIONS.ORDERS)
      .find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),

    db.collection(COLLECTIONS.ORDERS).countDocuments(query),
  ]);

  return {
    orders: orders.map((order) => ({
      ...order,
      id: order._id.toString(),
      _id: undefined,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getOrderById(
  orderId: string | string[],
  userId: string,
  userRole: string,
) {
  if (typeof orderId !== "string" || !ObjectId.isValid(orderId)) {
    throw new OrderServiceError("Invalid order ID");
  }

  const db = getDB();

  const order = await db.collection(COLLECTIONS.ORDERS).findOne({
    _id: new ObjectId(orderId),
  });

  if (!order) {
    throw new OrderServiceError("Order not found", 404);
  }

  const isBuyer = order.buyerId === userId;
  const isSeller = order.sellerId === userId;
  const isAdmin = userRole === "ADMIN";

  if (!isBuyer && !isSeller && !isAdmin) {
    throw new OrderServiceError(
      "You do not have permission to view this order",
      403,
    );
  }

  return {
    ...order,
    id: order._id.toString(),
    _id: undefined,
  };
}
