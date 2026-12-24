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

export type SellerOrderStatus =
  | "PLACED"
  | "CONFIRMED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED";

const SELLER_STATUS_TRANSITIONS: Record<string, SellerOrderStatus[]> = {
  PLACED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["SHIPPED", "CANCELLED"],
  SHIPPED: [],
  DELIVERED: [],
  CANCELLED: [],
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

function mapOrder(order: any) {
  return {
    ...order,
    id: order._id.toString(),
    _id: undefined,
  };
}

function getPagination(pageValue: unknown, limitValue: unknown) {
  const requestedPage = Number(pageValue) || 1;
  const requestedLimit = Number(limitValue) || 10;

  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const limit =
    Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, 50)
      : 10;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

/* -------------------------------------------------------
   BUYER: CREATE ORDER
------------------------------------------------------- */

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

/* -------------------------------------------------------
   BUYER: GET MY ORDERS
------------------------------------------------------- */

export async function getMyOrders(
  buyerId: string,
  pageValue: unknown = 1,
  limitValue: unknown = 10,
) {
  const db = getDB();
  const { page, limit, skip } = getPagination(pageValue, limitValue);

  // Only successfully paid orders are real orders.
  // This also hides old PENDING_PAYMENT records.
  const query = { buyerId, paymentStatus: "PAID" };

  const [orders, total] = await Promise.all([
    db
      .collection(COLLECTIONS.ORDERS)
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),

    db.collection(COLLECTIONS.ORDERS).countDocuments(query),
  ]);

  return {
    orders: orders.map(mapOrder),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/* -------------------------------------------------------
   BUYER: MARK ORDER AS DELIVERED
------------------------------------------------------- */

export async function markOrderAsDelivered(buyerId: string, orderId: string) {
  if (!ObjectId.isValid(orderId)) {
    throw new OrderServiceError("Invalid order ID");
  }

  const db = getDB();
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const orderObjectId = new ObjectId(orderId);

  const order = await ordersCollection.findOne({
    _id: orderObjectId,
    buyerId,
    paymentStatus: "PAID",
  });

  if (!order) {
    throw new OrderServiceError("Order not found", 404);
  }

  if (order.status !== "SHIPPED") {
    throw new OrderServiceError(
      "Only shipped orders can be marked as delivered",
      409,
    );
  }

  const now = new Date();

  const result = await ordersCollection.updateOne(
    {
      _id: orderObjectId,
      buyerId,
      status: "SHIPPED",
    },
    {
      $set: {
        status: "DELIVERED",
        deliveredAt: now,
        updatedAt: now,
      },
    },
  );

  if (result.matchedCount === 0) {
    throw new OrderServiceError(
      "This order has already been updated. Please refresh.",
      409,
    );
  }

  if (ObjectId.isValid(String(order.listingId))) {
    await listingsCollection.updateOne(
      {
        _id: new ObjectId(String(order.listingId)),
        availability: "RESERVED",
      },
      {
        $set: {
          availability: "SOLD",
          updatedAt: now,
        },
      },
    );
  }

  const updatedOrder = await ordersCollection.findOne({
    _id: orderObjectId,
    buyerId,
  });

  if (!updatedOrder) {
    throw new OrderServiceError("Updated order could not be found", 404);
  }

  return mapOrder(updatedOrder);
}

/* -------------------------------------------------------
   BUYER / SELLER / ADMIN: GET ORDER DETAILS
------------------------------------------------------- */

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

  if (!order || order.paymentStatus !== "PAID") {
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

  return mapOrder(order);
}

/* -------------------------------------------------------
   SELLER: GET MY ORDERS
------------------------------------------------------- */

export async function getSellerOrders(
  sellerId: string,
  pageValue: unknown = 1,
  limitValue: unknown = 10,
  statusValue?: unknown,
) {
  const db = getDB();
  const { page, limit, skip } = getPagination(pageValue, limitValue);

  const query: Record<string, unknown> = { sellerId, paymentStatus: "PAID" };

  const status = String(statusValue || "")
    .trim()
    .toUpperCase();

  const allowedStatuses: SellerOrderStatus[] = [
    "PLACED",
    "CONFIRMED",
    "SHIPPED",
    "DELIVERED",
    "CANCELLED",
  ];

  if (status) {
    if (!allowedStatuses.includes(status as SellerOrderStatus)) {
      throw new OrderServiceError("Invalid order status");
    }

    query.status = status;
  }

  const ordersCollection = db.collection(COLLECTIONS.ORDERS);

  const [orders, total] = await Promise.all([
    ordersCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),

    ordersCollection.countDocuments(query),
  ]);

  return {
    orders: orders.map(mapOrder),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/* -------------------------------------------------------
   SELLER: UPDATE ORDER STATUS
------------------------------------------------------- */

export async function updateSellerOrderStatus(
  sellerId: string,
  orderId: string,
  nextStatusValue: unknown,
) {
  if (!ObjectId.isValid(orderId)) {
    throw new OrderServiceError("Invalid order ID");
  }

  const nextStatus = String(nextStatusValue || "")
    .trim()
    .toUpperCase() as SellerOrderStatus;

  // Seller can confirm, ship or cancel.
  // Only the buyer can mark an order as delivered.
  const allowedStatuses: SellerOrderStatus[] = [
    "CONFIRMED",
    "SHIPPED",
    "CANCELLED",
  ];

  if (!allowedStatuses.includes(nextStatus)) {
    throw new OrderServiceError("Sellers cannot mark orders as delivered", 403);
  }

  const db = getDB();
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const orderObjectId = new ObjectId(orderId);

  const order = await ordersCollection.findOne({
    _id: orderObjectId,
    sellerId,
    paymentStatus: "PAID",
  });

  if (!order) {
    throw new OrderServiceError("Order not found", 404);
  }

  const currentStatus = String(order.status);
  const allowedNextStatuses = SELLER_STATUS_TRANSITIONS[currentStatus] || [];

  if (!allowedNextStatuses.includes(nextStatus)) {
    throw new OrderServiceError(
      `Cannot change order status from ${currentStatus} to ${nextStatus}`,
      409,
    );
  }

  const now = new Date();

  const updateResult = await ordersCollection.updateOne(
    {
      _id: orderObjectId,
      sellerId,
      paymentStatus: "PAID",
      status: currentStatus,
    },
    {
      $set: {
        status: nextStatus,
        updatedAt: now,
      },
    },
  );

  if (updateResult.matchedCount === 0) {
    throw new OrderServiceError(
      "This order was updated by another request. Please refresh and try again.",
      409,
    );
  }

  if (nextStatus === "CANCELLED") {
    await listingsCollection.updateOne(
      {
        _id: new ObjectId(String(order.listingId)),
        sellerId,
        availability: "RESERVED",
      },
      {
        $set: {
          availability: "AVAILABLE",
          updatedAt: now,
        },
      },
    );
  }

  const updatedOrder = await ordersCollection.findOne({
    _id: orderObjectId,
    sellerId,
  });

  if (!updatedOrder) {
    throw new OrderServiceError("Updated order could not be found", 404);
  }

  return mapOrder(updatedOrder);
}
