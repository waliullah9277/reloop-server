import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export class AdminOrderServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "AdminOrderServiceError";
    this.statusCode = statusCode;
  }
}

type OrderStatusFilter =
  | "ALL"
  | "PLACED"
  | "CONFIRMED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED";

type PaymentStatusFilter = "ALL" | "PENDING" | "PAID" | "FAILED";

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getPagination(pageValue: unknown, limitValue: unknown) {
  const requestedPage = Number(pageValue) || 1;
  const requestedLimit = Number(limitValue) || DEFAULT_LIMIT;

  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const limit =
    Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

function normalizeOrderStatus(value: unknown): OrderStatusFilter {
  const status = String(value || "ALL")
    .trim()
    .toUpperCase();

  const allowed: OrderStatusFilter[] = [
    "ALL",
    "PLACED",
    "CONFIRMED",
    "SHIPPED",
    "DELIVERED",
    "CANCELLED",
  ];

  if (!allowed.includes(status as OrderStatusFilter)) {
    throw new AdminOrderServiceError("Invalid order status filter");
  }

  return status as OrderStatusFilter;
}

function normalizePaymentStatus(value: unknown): PaymentStatusFilter {
  const status = String(value || "ALL")
    .trim()
    .toUpperCase();

  const allowed: PaymentStatusFilter[] = ["ALL", "PENDING", "PAID", "FAILED"];

  if (!allowed.includes(status as PaymentStatusFilter)) {
    throw new AdminOrderServiceError("Invalid payment status filter");
  }

  return status as PaymentStatusFilter;
}

function formatPayment(
  payment: Record<string, any> | null,
  order?: Record<string, any>,
) {
  const source = payment || {};
  const fallback = order || {};

  return {
    id: source._id?.toString?.() || "",

    status: String(
      source.status || fallback.paymentStatus || "UNKNOWN",
    ).toUpperCase(),

    method:
      source.method ||
      source.paymentMethod ||
      fallback.paymentMethod ||
      "STRIPE",

    provider: source.provider || source.method || "STRIPE",

    transactionId:
      source.transactionId ||
      source.stripePaymentIntentId ||
      source.stripeCheckoutSessionId ||
      fallback.transactionId ||
      fallback.stripePaymentIntentId ||
      fallback.stripeCheckoutSessionId ||
      "",

    stripeCheckoutSessionId:
      source.stripeCheckoutSessionId || fallback.stripeCheckoutSessionId || "",

    stripePaymentIntentId:
      source.stripePaymentIntentId || fallback.stripePaymentIntentId || "",

    amount: Number(
      source.totalAmount ?? source.amount ?? fallback.totalAmount ?? 0,
    ),

    currency: source.currency || fallback.currency || "BDT",

    createdAt: source.createdAt || fallback.createdAt || null,
    paidAt: source.paidAt || fallback.paidAt || null,
    updatedAt: source.updatedAt || fallback.updatedAt || null,
  };
}

function formatOrder(
  order: Record<string, any>,
  payment: Record<string, any> | null,
) {
  const id = order._id?.toString?.() || String(order.id || "");
  const formattedPayment = formatPayment(payment, order);

  return {
    id,

    orderNumber: order.orderNumber || `RL-${id.slice(-8).toUpperCase()}`,

    status: String(order.status || "PLACED").toUpperCase(),

    paymentStatus: formattedPayment.status,

    buyer: {
      id: String(order.buyerId || ""),
      name: order.buyerName || "Unknown Buyer",
      email: order.buyerEmail || "",
    },

    seller: {
      id: String(order.sellerId || ""),
      name: order.sellerName || "Unknown Seller",
    },

    product: {
      title: order.product?.title || "Product",
      image: order.product?.image || "",
      condition: order.product?.condition || "",
      categoryName: order.product?.categoryName || "",
      location: order.product?.location || "",
    },

    quantity: Number(order.quantity || 1),
    unitPrice: Number(order.unitPrice || order.totalAmount || 0),
    totalAmount: Number(order.totalAmount || 0),
    currency: order.currency || "BDT",

    payment: formattedPayment,

    deliveryInfo: order.deliveryInfo || null,

    createdAt: order.createdAt || null,
    updatedAt: order.updatedAt || null,
    paidAt: order.paidAt || payment?.paidAt || null,
  };
}

function formatAdminPayment(payment: Record<string, any>) {
  return {
    id: payment._id?.toString?.() || String(payment.id || ""),

    orderId: payment.orderId ? String(payment.orderId) : "",
    orderNumber: payment.orderNumber || "",

    status: String(payment.status || "UNKNOWN").toUpperCase(),

    buyer: {
      id: String(payment.buyerId || ""),
      name: payment.buyerName || "Unknown Buyer",
      email: payment.buyerEmail || "",
    },

    seller: {
      id: String(payment.sellerId || ""),
      name: payment.sellerName || "Unknown Seller",
    },

    product: {
      title: payment.product?.title || "Product",
      image: payment.product?.image || "",
    },

    amount: Number(payment.totalAmount ?? payment.amount ?? 0),
    currency: payment.currency || "BDT",

    method: payment.method || payment.paymentMethod || "STRIPE",
    provider: payment.provider || payment.method || "STRIPE",

    transactionId:
      payment.transactionId ||
      payment.stripePaymentIntentId ||
      payment.stripeCheckoutSessionId ||
      "",

    stripeCheckoutSessionId: payment.stripeCheckoutSessionId || "",
    stripePaymentIntentId: payment.stripePaymentIntentId || "",

    createdAt: payment.createdAt || null,
    paidAt: payment.paidAt || null,
    updatedAt: payment.updatedAt || null,
  };
}

async function getPaymentsForOrders(orders: Record<string, any>[]) {
  const db = getDB();

  const paymentCollection = db.collection(COLLECTIONS.PAYMENTS);

  const objectIds = orders
    .map((order) => order._id)
    .filter((id) => id instanceof ObjectId);

  const orderIds = objectIds.map((id) => id.toString());

  if (objectIds.length === 0) {
    return new Map<string, Record<string, any>>();
  }

  const payments = await paymentCollection
    .find({
      $or: [{ _id: { $in: objectIds } }, { orderId: { $in: orderIds } }],
    })
    .toArray();

  const paymentMap = new Map<string, Record<string, any>>();

  for (const payment of payments) {
    if (payment._id) {
      paymentMap.set(String(payment._id), payment);
    }

    if (payment.orderId) {
      paymentMap.set(String(payment.orderId), payment);
    }
  }

  return paymentMap;
}

// ==========================================
// ADMIN: GET ALL ORDERS
// ==========================================

export async function getAdminOrders(params: {
  page?: unknown;
  limit?: unknown;
  search?: unknown;
  status?: unknown;
  paymentStatus?: unknown;
}) {
  const db = getDB();

  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

  const { page, limit, skip } = getPagination(params.page, params.limit);

  const status = normalizeOrderStatus(params.status);
  const paymentStatus = normalizePaymentStatus(params.paymentStatus);

  const search = typeof params.search === "string" ? params.search.trim() : "";

  const query: Record<string, any> = {};

  if (status !== "ALL") {
    query.status = status;
  }

  if (paymentStatus !== "ALL") {
    query.paymentStatus = paymentStatus;
  }

  if (search) {
    const regex = {
      $regex: escapeRegex(search),
      $options: "i",
    };

    const searchConditions: Record<string, any>[] = [
      { orderNumber: regex },
      { buyerName: regex },
      { buyerEmail: regex },
      { sellerName: regex },
      { "product.title": regex },
      { transactionId: regex },
      { stripePaymentIntentId: regex },
      { stripeCheckoutSessionId: regex },
    ];

    // Also search payment records because transaction IDs
    // are stored in the payments collection.
    const matchingPayments = await paymentsCollection
      .find({
        $or: [
          { orderNumber: regex },
          { buyerName: regex },
          { buyerEmail: regex },
          { sellerName: regex },
          { transactionId: regex },
          { stripePaymentIntentId: regex },
          { stripeCheckoutSessionId: regex },
        ],
      })
      .project({ _id: 1, orderId: 1 })
      .toArray();

    const linkedOrderIds: ObjectId[] = [];

    for (const payment of matchingPayments) {
      if (payment._id instanceof ObjectId) {
        linkedOrderIds.push(payment._id);
      }

      if (payment.orderId && ObjectId.isValid(String(payment.orderId))) {
        linkedOrderIds.push(new ObjectId(String(payment.orderId)));
      }
    }

    if (linkedOrderIds.length > 0) {
      searchConditions.push({
        _id: { $in: linkedOrderIds },
      });
    }

    query.$or = searchConditions;
  }

  const [total, orders] = await Promise.all([
    ordersCollection.countDocuments(query),

    ordersCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);

  const paymentMap = await getPaymentsForOrders(orders);

  const formattedOrders = orders.map((order) =>
    formatOrder(order, paymentMap.get(String(order._id)) || null),
  );

  const totalPages = Math.ceil(total / limit);

  return {
    orders: formattedOrders,

    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}

// ==========================================
// ADMIN: GET SINGLE ORDER
// ==========================================

export async function getAdminOrderById(orderId: string) {
  if (!ObjectId.isValid(orderId)) {
    throw new AdminOrderServiceError("Invalid order ID");
  }

  const db = getDB();

  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

  const objectId = new ObjectId(orderId);

  const order = await ordersCollection.findOne({
    _id: objectId,
  });

  if (!order) {
    throw new AdminOrderServiceError("Order not found", 404);
  }

  const payment = await paymentsCollection.findOne({
    $or: [{ _id: objectId }, { orderId }],
  });

  return formatOrder(order, payment);
}

// ==========================================
// ADMIN: GET PAYMENT TRANSACTIONS
// ==========================================

export async function getAdminPayments(params: {
  page?: unknown;
  limit?: unknown;
  search?: unknown;
  status?: unknown;
}) {
  const db = getDB();

  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

  const { page, limit, skip } = getPagination(params.page, params.limit);

  const status = normalizePaymentStatus(params.status);

  const search = typeof params.search === "string" ? params.search.trim() : "";

  const query: Record<string, any> = {};

  if (status !== "ALL") {
    query.status = status;
  }

  if (search) {
    const regex = {
      $regex: escapeRegex(search),
      $options: "i",
    };

    query.$or = [
      { orderNumber: regex },
      { buyerName: regex },
      { buyerEmail: regex },
      { sellerName: regex },
      { transactionId: regex },
      { stripePaymentIntentId: regex },
      { stripeCheckoutSessionId: regex },
      { "product.title": regex },
    ];
  }

  const [total, payments] = await Promise.all([
    paymentsCollection.countDocuments(query),

    paymentsCollection
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    payments: payments.map(formatAdminPayment),

    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}

// ==========================================
// ADMIN: GET SINGLE PAYMENT
// ==========================================

export async function getAdminPaymentById(paymentId: string) {
  if (!ObjectId.isValid(paymentId)) {
    throw new AdminOrderServiceError("Invalid payment ID");
  }

  const db = getDB();

  const payment = await db.collection(COLLECTIONS.PAYMENTS).findOne({
    _id: new ObjectId(paymentId),
  });

  if (!payment) {
    throw new AdminOrderServiceError("Payment not found", 404);
  }

  return formatAdminPayment(payment);
}

// ==========================================
// ADMIN: ORDER & PAYMENT SUMMARY
// ==========================================

export async function getAdminOrdersSummary() {
  const db = getDB();

  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

  const [
    totalOrders,
    paidOrders,
    cancelledOrders,
    totalPayments,
    pendingPayments,
    paidPayments,
    failedPayments,
    revenueResult,
  ] = await Promise.all([
    ordersCollection.countDocuments({}),

    ordersCollection.countDocuments({
      paymentStatus: "PAID",
    }),

    ordersCollection.countDocuments({
      status: "CANCELLED",
    }),

    paymentsCollection.countDocuments({}),

    paymentsCollection.countDocuments({
      status: "PENDING",
    }),

    paymentsCollection.countDocuments({
      status: "PAID",
    }),

    paymentsCollection.countDocuments({
      status: "FAILED",
    }),

    paymentsCollection
      .aggregate([
        {
          $match: {
            status: "PAID",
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
  ]);

  return {
    orders: {
      total: totalOrders,
      paid: paidOrders,
      cancelled: cancelledOrders,
    },

    payments: {
      total: totalPayments,
      pending: pendingPayments,
      paid: paidPayments,
      failed: failedPayments,
    },

    revenue: Number(revenueResult[0]?.totalRevenue || 0),
    currency: "BDT",

    generatedAt: new Date().toISOString(),
  };
}
