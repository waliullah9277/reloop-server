import Stripe from "stripe";
import { ObjectId, type Filter, type Document } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;

function getStripe() {
  if (!stripeSecretKey) {
    throw new Error("STRIPE_SECRET_KEY is missing");
  }

  return new Stripe(stripeSecretKey);
}

export class PaymentServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "PaymentServiceError";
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

type CheckoutInput = {
  listingId: string;
  deliveryInfo: DeliveryInfo;
};

type CancelCheckoutInput = {
  paymentId?: string;
  orderId?: string;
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
    throw new PaymentServiceError("Delivery information is required");
  }

  const fullName = String(info.fullName || "").trim();
  const phone = String(info.phone || "").trim();
  const address = String(info.address || "").trim();
  const city = String(info.city || "").trim();

  if (!fullName || !phone || !address || !city) {
    throw new PaymentServiceError(
      "Full name, phone, address and city are required",
    );
  }

  if (fullName.length > 100 || phone.length > 20) {
    throw new PaymentServiceError("Invalid delivery information");
  }

  if (address.length > 500 || city.length > 100) {
    throw new PaymentServiceError("Delivery address is too long");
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

function getClientUrl() {
  return (process.env.CLIENT_URL || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
}

function toStripeAmount(amount: number) {
  const stripeAmount = Math.round(amount * 100);

  if (!Number.isSafeInteger(stripeAmount) || stripeAmount <= 0) {
    throw new PaymentServiceError("Invalid payment amount");
  }

  return stripeAmount;
}

function getPaymentStatus(payment: any): "PENDING" | "PAID" | "FAILED" {
  if (payment?.status === "PAID") return "PAID";
  if (payment?.status === "FAILED") return "FAILED";
  return "PENDING";
}

async function releasePaymentReservation(payment: any) {
  if (!payment || !ObjectId.isValid(String(payment.listingId || ""))) {
    return;
  }

  const db = getDB();
  const paymentId = String(payment._id);

  await db.collection(COLLECTIONS.LISTINGS).updateOne(
    {
      _id: new ObjectId(String(payment.listingId)),
      availability: "RESERVED",
      reservedPaymentId: paymentId,
    },
    {
      $set: {
        availability: "AVAILABLE",
        updatedAt: new Date(),
      },
      $unset: {
        reservedPaymentId: "",
        reservedAt: "",
        reservedUntil: "",
      },
    },
  );
}

/* -------------------------------------------------------
   CREATE STRIPE CHECKOUT SESSION

   No order is created at this stage.
   Only a payment attempt is stored until Stripe confirms
   a successful payment.

   Buyer email is taken directly from the authenticated
   ReLoop user's MongoDB account.
------------------------------------------------------- */

export async function createCheckoutSession(
  buyerId: string,
  input: CheckoutInput,
) {
  const db = getDB();

  if (!input || !ObjectId.isValid(input.listingId)) {
    throw new PaymentServiceError("Invalid product ID");
  }

  const deliveryInfo = validateDeliveryInfo(input.deliveryInfo);

  // Close the buyer's previous unpaid Checkout Session
  // for this same listing before creating another one.
  const previousCheckout = await prepareCheckoutForListing(
    buyerId,
    input.listingId,
  );

  if (previousCheckout.status === "PAID") {
    throw new PaymentServiceError(
      "Your previous payment was successful. Please check My Orders.",
      409,
    );
  }

  if (previousCheckout.status === "PROCESSING") {
    throw new PaymentServiceError(
      "Your previous payment is still processing. Please check again shortly.",
      409,
    );
  }

  const usersCollection = db.collection(COLLECTIONS.USERS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
  const categoriesCollection = db.collection(COLLECTIONS.CATEGORIES);
  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

  const buyer = await usersCollection.findOne({
    ...getUserQuery(buyerId),
    isBanned: { $ne: true },
  });

  if (!buyer) {
    throw new PaymentServiceError("Buyer account was not found", 404);
  }

  // IMPORTANT:
  // Use the email stored in the logged-in ReLoop account.
  // Do not accept email from the frontend checkout payload.
  const buyerEmail = String(buyer.email || "")
    .trim()
    .toLowerCase();

  if (!buyerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
    throw new PaymentServiceError(
      "A valid email address is required for Stripe checkout",
      400,
    );
  }

  // Use one Stripe instance for creating and expiring this session.
  const stripe = getStripe();

  const listingId = new ObjectId(input.listingId);

  const listing = await listingsCollection.findOne({
    _id: listingId,
    status: "APPROVED",
    availability: { $nin: ["RESERVED", "SOLD"] },
  });

  if (!listing) {
    throw new PaymentServiceError(
      "This product is not available for purchase",
      404,
    );
  }

  if (String(listing.sellerId) === buyerId) {
    throw new PaymentServiceError("You cannot order your own product");
  }

  if (!ObjectId.isValid(String(listing.categoryId))) {
    throw new PaymentServiceError("Product category is invalid", 409);
  }

  const category = await categoriesCollection.findOne({
    _id: new ObjectId(String(listing.categoryId)),
    isActive: true,
  });

  if (!category) {
    throw new PaymentServiceError(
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
    throw new PaymentServiceError("This seller is currently unavailable", 409);
  }

  const price = Number(listing.price);

  if (!Number.isFinite(price) || price <= 0) {
    throw new PaymentServiceError("Product price is invalid", 409);
  }

  const currency = String(listing.currency || "BDT").toLowerCase();

  const paymentId = new ObjectId();
  const paymentIdString = paymentId.toString();

  const now = new Date();

  const orderNumber = `RL-${Date.now()}-${listingId
    .toString()
    .slice(-5)
    .toUpperCase()}`;

  // Reserve the product temporarily for this payment attempt.
  const reservedUntil = new Date(now.getTime() + 35 * 60 * 1000);

  const reservation = await listingsCollection.updateOne(
    {
      _id: listingId,
      status: "APPROVED",
      availability: { $nin: ["RESERVED", "SOLD"] },
    },
    {
      $set: {
        availability: "RESERVED",
        reservedPaymentId: paymentIdString,
        reservedAt: now,
        reservedUntil,
        updatedAt: now,
      },
    },
  );

  if (reservation.matchedCount === 0) {
    throw new PaymentServiceError(
      "Sorry, this product has already been ordered",
      409,
    );
  }

  const paymentRecord = {
    _id: paymentId,
    orderNumber,

    buyerId,
    buyerName: buyer.name || deliveryInfo.fullName,
    buyerEmail,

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
    amount: price,
    unitPrice: price,
    totalAmount: price,
    currency: currency.toUpperCase(),

    deliveryInfo,

    paymentMethod: "STRIPE",
    method: "STRIPE",
    provider: "STRIPE",
    status: "PENDING",

    // Set only after Stripe confirms the transaction.
    orderId: null,
    transactionId: null,
    gatewayResponse: null,
    stripeCheckoutSessionId: null,
    stripePaymentIntentId: null,

    reservedUntil,

    createdAt: now,
    updatedAt: now,
  };

  let checkoutSession: Stripe.Checkout.Session | null = null;
  let paymentInserted = false;

  try {
    // Create only a payment attempt.
    // No order is created before successful Stripe payment.
    await paymentsCollection.insertOne(paymentRecord);

    paymentInserted = true;

    const metadata = {
      paymentId: paymentIdString,
      buyerId,
      listingId: listingId.toString(),
      buyerEmail,
      orderNumber,
    };

    checkoutSession = await stripe.checkout.sessions.create(
      {
        mode: "payment",

        // Show the logged-in ReLoop buyer's email on Stripe Checkout.
        customer_email: buyerEmail,

        // Stripe creates a Customer after successful payment.
        customer_creation: "always",

        expires_at: Math.floor(reservedUntil.getTime() / 1000),

        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: toStripeAmount(price),
              product_data: {
                name: String(listing.title || "ReLoop Product").slice(0, 250),
                description: `ReLoop Payment ${orderNumber}`,
              },
            },
          },
        ],

        metadata,

        payment_intent_data: {
          receipt_email: buyerEmail,
          metadata,
        },

        success_url: `${getClientUrl()}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,

        cancel_url: `${getClientUrl()}/checkout/cancelled?paymentId=${paymentIdString}`,
      },
      {
        idempotencyKey: `reloop-payment-${paymentIdString}`,
      },
    );

    await paymentsCollection.updateOne(
      { _id: paymentId },
      {
        $set: {
          stripeCheckoutSessionId: checkoutSession.id,

          stripePaymentIntentId:
            typeof checkoutSession.payment_intent === "string"
              ? checkoutSession.payment_intent
              : null,

          updatedAt: new Date(),
        },
      },
    );

    return {
      paymentId: paymentIdString,
      buyerEmail,
      checkoutUrl: checkoutSession.url,
      sessionId: checkoutSession.id,
      amount: price,
      currency: currency.toUpperCase(),
    };
  } catch (error) {
    if (checkoutSession) {
      try {
        await stripe.checkout.sessions.expire(checkoutSession.id);
      } catch (expireError) {
        console.error("Could not expire Stripe session:", expireError);
      }
    }

    if (paymentInserted) {
      await paymentsCollection.deleteOne({ _id: paymentId });
    }

    await listingsCollection.updateOne(
      {
        _id: listingId,
        availability: "RESERVED",
        reservedPaymentId: paymentIdString,
      },
      {
        $set: {
          availability: "AVAILABLE",
          updatedAt: new Date(),
        },
        $unset: {
          reservedPaymentId: "",
          reservedAt: "",
          reservedUntil: "",
        },
      },
    );

    throw error;
  }
}

/* -------------------------------------------------------
   MARK PAYMENT SUCCESSFUL

   The actual order is created only after Stripe confirms
   the payment as paid.
------------------------------------------------------- */

async function completePaidPayment(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") {
    return;
  }

  const paymentId = session.metadata?.paymentId;

  if (!paymentId || !ObjectId.isValid(paymentId)) {
    throw new PaymentServiceError("Invalid payment metadata", 400);
  }

  const db = getDB();

  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const paymentObjectId = new ObjectId(paymentId);

  const payment = await paymentsCollection.findOne({
    _id: paymentObjectId,
  });

  if (!payment) {
    throw new PaymentServiceError("Payment record was not found", 404);
  }

  if (
    payment.stripeCheckoutSessionId &&
    payment.stripeCheckoutSessionId !== session.id
  ) {
    throw new PaymentServiceError("Stripe session does not match payment", 409);
  }

  // Verify the successful Stripe payment against server-stored values.
  const expectedAmount = toStripeAmount(Number(payment.totalAmount));

  const expectedCurrency = String(payment.currency || "BDT").toLowerCase();

  if (
    session.mode !== "payment" ||
    session.amount_total !== expectedAmount ||
    String(session.currency || "").toLowerCase() !== expectedCurrency ||
    session.metadata?.buyerId !== payment.buyerId ||
    session.metadata?.listingId !== payment.listingId
  ) {
    throw new PaymentServiceError(
      "Stripe payment details do not match the original checkout",
      409,
    );
  }

  const now = new Date();

  const order = {
    orderNumber: payment.orderNumber,

    buyerId: payment.buyerId,
    buyerName: payment.buyerName,

    buyerEmail:
      session.customer_details?.email ||
      session.customer_email ||
      payment.buyerEmail ||
      "",

    sellerId: payment.sellerId,
    sellerName: payment.sellerName,

    listingId: payment.listingId,
    product: payment.product,

    quantity: payment.quantity || 1,
    unitPrice: payment.unitPrice,
    totalAmount: payment.totalAmount,
    currency: payment.currency,

    deliveryInfo: payment.deliveryInfo,

    paymentMethod: "STRIPE",
    paymentStatus: "PAID",
    status: "CONFIRMED",

    stripeCheckoutSessionId: session.id,

    stripePaymentIntentId:
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : null,

    createdAt: payment.createdAt || now,
    paidAt: now,
    updatedAt: now,
  };

  // Payment ID is used as order ID to prevent duplicate orders
  // if Stripe sends the same webhook more than once.
  await ordersCollection.updateOne(
    { _id: paymentObjectId },
    { $setOnInsert: order },
    { upsert: true },
  );

  await paymentsCollection.updateOne(
    { _id: paymentObjectId },
    {
      $set: {
        status: "PAID",
        orderId: paymentId,

        transactionId: order.stripePaymentIntentId || session.id,

        method: "STRIPE",
        buyerEmail: order.buyerEmail,

        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId: order.stripePaymentIntentId,

        gatewayResponse: {
          checkoutSessionId: session.id,
          paymentIntentId: order.stripePaymentIntentId,
          paymentStatus: session.payment_status,
          customerEmail: order.buyerEmail,
          amountTotal: session.amount_total,
          currency: session.currency,
        },

        paidAt: now,
        updatedAt: now,
      },
    },
  );

  // Payment succeeded. Mark the one-off product as SOLD.
  await listingsCollection.updateOne(
    {
      _id: new ObjectId(String(payment.listingId)),
      availability: "RESERVED",
      reservedPaymentId: paymentId,
    },
    {
      $unset: {
        reservedPaymentId: "",
        reservedAt: "",
        reservedUntil: "",
      },
      $set: {
        availability: "SOLD",
        updatedAt: now,
      },
    },
  );
}

/* -------------------------------------------------------
   LEGACY SESSION SUPPORT
   Older sessions used orderId metadata.
------------------------------------------------------- */

async function completeLegacyPaidOrder(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return;

  const orderId = session.metadata?.orderId;

  if (!orderId || !ObjectId.isValid(orderId)) return;

  const db = getDB();

  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

  const orderObjectId = new ObjectId(orderId);

  const order = await ordersCollection.findOne({
    _id: orderObjectId,
  });

  if (!order) return;

  if (order.paymentStatus === "PAID") return;
  if (order.status !== "PENDING_PAYMENT") return;

  const now = new Date();

  await ordersCollection.updateOne(
    {
      _id: orderObjectId,
      status: "PENDING_PAYMENT",
      paymentStatus: "PENDING",
    },
    {
      $set: {
        sellerId: order.pendingSellerId,
        status: "CONFIRMED",
        paymentStatus: "PAID",

        buyerEmail:
          session.customer_details?.email ||
          session.customer_email ||
          order.buyerEmail ||
          "",

        paidAt: now,
        updatedAt: now,
      },
      $unset: {
        pendingSellerId: "",
      },
    },
  );

  await paymentsCollection.updateOne(
    { orderId },
    {
      $set: {
        status: "PAID",
        orderId,

        transactionId:
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : session.id,

        method: "STRIPE",

        buyerEmail:
          session.customer_details?.email ||
          session.customer_email ||
          order.buyerEmail ||
          "",

        stripePaymentIntentId:
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : null,

        gatewayResponse: {
          checkoutSessionId: session.id,

          paymentIntentId:
            typeof session.payment_intent === "string"
              ? session.payment_intent
              : null,

          paymentStatus: session.payment_status,
        },

        paidAt: now,
        updatedAt: now,
      },
    },
  );
}

async function markPaymentFailed(paymentId: string) {
  if (!ObjectId.isValid(paymentId)) return;

  const db = getDB();

  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

  const paymentObjectId = new ObjectId(paymentId);

  const payment = await paymentsCollection.findOne({
    _id: paymentObjectId,
  });

  if (!payment || payment.status !== "PENDING") return;

  const now = new Date();

  const result = await paymentsCollection.updateOne(
    {
      _id: paymentObjectId,
      status: "PENDING",
    },
    {
      $set: {
        status: "FAILED",
        failedAt: now,
        updatedAt: now,
      },
    },
  );

  if (result.matchedCount > 0) {
    await releasePaymentReservation(payment);
  }
}

type PrepareCheckoutResult = {
  status: "READY" | "PAID" | "PROCESSING";
  paymentId?: string;
  orderId?: string;
  orderNumber?: string;
};

/**
 * Called when a buyer opens checkout for a listing.
 *
 * Previous unpaid Stripe sessions are expired before creating
 * a new checkout for the same buyer and listing.
 */
export async function prepareCheckoutForListing(
  buyerId: string,
  listingId: string,
): Promise<PrepareCheckoutResult> {
  if (!ObjectId.isValid(listingId)) {
    throw new PaymentServiceError("Invalid product ID");
  }

  const db = getDB();

  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);
  const ordersCollection = db.collection(COLLECTIONS.ORDERS);

  const completedPayments = await paymentsCollection
    .find({
      buyerId,
      listingId,
      status: "PAID",
    })
    .sort({ createdAt: -1 })
    .toArray();

  for (const completedPayment of completedPayments) {
    const existingOrder = await ordersCollection.findOne({
      _id: completedPayment._id,
      buyerId,
      paymentStatus: "PAID",
      status: { $ne: "CANCELLED" },
    });

    if (existingOrder) {
      return {
        status: "PAID",
        paymentId: String(completedPayment._id),
        orderId: String(completedPayment._id),
        orderNumber: String(completedPayment.orderNumber || ""),
      };
    }
  }

  const pendingPayments = await paymentsCollection
    .find({
      buyerId,
      listingId,
      status: "PENDING",
    })
    .sort({ createdAt: -1 })
    .toArray();

  if (pendingPayments.length === 0) {
    return { status: "READY" };
  }

  let paidPayment: any = null;
  let processingPayment: any = null;

  const stripe = getStripe();

  for (const payment of pendingPayments) {
    const paymentId = String(payment._id);

    if (!payment.stripeCheckoutSessionId) {
      await markPaymentFailed(paymentId);
      continue;
    }

    let session: Stripe.Checkout.Session;

    try {
      session = await stripe.checkout.sessions.retrieve(
        payment.stripeCheckoutSessionId,
      );
    } catch (error) {
      console.error("Could not retrieve previous Stripe session:", error);

      throw new PaymentServiceError(
        "Unable to verify your previous payment session. Please try again.",
        503,
      );
    }

    if (session.payment_status === "paid") {
      await completePaidPayment(session);
      paidPayment = payment;
      continue;
    }

    if (session.status === "expired") {
      await markPaymentFailed(paymentId);
      continue;
    }

    if (session.status === "open") {
      try {
        const expiredSession = await stripe.checkout.sessions.expire(
          session.id,
        );

        if (expiredSession.status === "expired") {
          await markPaymentFailed(paymentId);
        } else {
          processingPayment = payment;
        }
      } catch (expireError) {
        // Check again because payment could complete during expiration.
        try {
          const latestSession = await stripe.checkout.sessions.retrieve(
            session.id,
          );

          if (latestSession.payment_status === "paid") {
            await completePaidPayment(latestSession);
            paidPayment = payment;
          } else if (latestSession.status === "expired") {
            await markPaymentFailed(paymentId);
          } else {
            processingPayment = payment;

            console.error("Stripe session could not be expired:", expireError);
          }
        } catch (retrieveError) {
          console.error(
            "Could not verify Stripe session after cancel:",
            retrieveError,
          );

          throw new PaymentServiceError(
            "Unable to safely close your previous payment session. Please try again.",
            503,
          );
        }
      }

      continue;
    }

    // Do not release a session while asynchronous payment is processing.
    processingPayment = payment;
  }

  if (paidPayment) {
    return {
      status: "PAID",
      paymentId: String(paidPayment._id),
      orderId: String(paidPayment._id),
      orderNumber: String(paidPayment.orderNumber || ""),
    };
  }

  if (processingPayment) {
    return {
      status: "PROCESSING",
      paymentId: String(processingPayment._id),
      orderNumber: String(processingPayment.orderNumber || ""),
    };
  }

  return { status: "READY" };
}

/**
 * Lazy cleanup for abandoned Stripe reservations.
 */
export async function cleanupExpiredListingReservations(): Promise<void> {
  try {
    const db = getDB();

    const listingsCollection = db.collection(COLLECTIONS.LISTINGS);
    const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

    const reservedListings = await listingsCollection
      .find({
        availability: "RESERVED",
        reservedPaymentId: { $type: "string" },
      })
      .limit(100)
      .toArray();

    if (reservedListings.length === 0) return;

    const now = Date.now();

    const stripe = getStripe();

    for (const listing of reservedListings) {
      const paymentId = String(listing.reservedPaymentId || "");

      if (!ObjectId.isValid(paymentId)) continue;

      const payment = await paymentsCollection.findOne({
        _id: new ObjectId(paymentId),
      });

      if (!payment) {
        const fallbackStart = listing.reservedAt || listing.updatedAt;

        const fallbackStartMs = fallbackStart
          ? new Date(fallbackStart).getTime()
          : NaN;

        if (
          Number.isFinite(fallbackStartMs) &&
          now >= fallbackStartMs + 35 * 60 * 1000
        ) {
          await listingsCollection.updateOne(
            {
              _id: listing._id,
              availability: "RESERVED",
              reservedPaymentId: paymentId,
            },
            {
              $set: {
                availability: "AVAILABLE",
                updatedAt: new Date(),
              },
              $unset: {
                reservedPaymentId: "",
                reservedAt: "",
                reservedUntil: "",
              },
            },
          );
        }

        continue;
      }

      if (payment.status === "PAID") {
        await listingsCollection.updateOne(
          {
            _id: listing._id,
            availability: "RESERVED",
            reservedPaymentId: paymentId,
          },
          {
            $unset: {
              reservedPaymentId: "",
              reservedAt: "",
              reservedUntil: "",
            },
            $set: {
              availability: "SOLD",
              updatedAt: new Date(),
            },
          },
        );

        continue;
      }

      if (payment.status === "FAILED") {
        await releasePaymentReservation(payment);
        continue;
      }

      const expiryValue =
        listing.reservedUntil ||
        payment.reservedUntil ||
        (payment.createdAt
          ? new Date(new Date(payment.createdAt).getTime() + 35 * 60 * 1000)
          : null);

      const expiryMs = expiryValue ? new Date(expiryValue).getTime() : NaN;

      if (!Number.isFinite(expiryMs) || now < expiryMs) continue;

      if (!payment.stripeCheckoutSessionId) {
        await markPaymentFailed(paymentId);
        continue;
      }

      try {
        let session = await stripe.checkout.sessions.retrieve(
          payment.stripeCheckoutSessionId,
        );

        if (session.payment_status === "paid") {
          await completePaidPayment(session);
          continue;
        }

        if (session.status === "open") {
          session = await stripe.checkout.sessions.expire(session.id);
        }

        if (session.status === "expired") {
          await markPaymentFailed(paymentId);
        }
      } catch (error) {
        console.error("Expired listing reservation cleanup failed:", error);
      }
    }
  } catch (error) {
    console.error("Listing reservation cleanup error:", error);
  }
}

async function failLegacyPendingOrder(session: Stripe.Checkout.Session) {
  const orderId = session.metadata?.orderId;

  if (!orderId || !ObjectId.isValid(orderId)) return;

  const db = getDB();

  const ordersCollection = db.collection(COLLECTIONS.ORDERS);
  const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);
  const listingsCollection = db.collection(COLLECTIONS.LISTINGS);

  const orderObjectId = new ObjectId(orderId);

  const order = await ordersCollection.findOne({
    _id: orderObjectId,
    status: "PENDING_PAYMENT",
    paymentStatus: "PENDING",
  });

  if (!order) return;

  const now = new Date();

  // Remove old unpaid order documents created by the previous flow.
  await ordersCollection.deleteOne({
    _id: orderObjectId,
    status: "PENDING_PAYMENT",
    paymentStatus: "PENDING",
  });

  await paymentsCollection.updateOne(
    { orderId },
    {
      $set: {
        status: "FAILED",
        failedAt: now,
        updatedAt: now,
      },
    },
  );

  if (ObjectId.isValid(String(order.listingId))) {
    await listingsCollection.updateOne(
      {
        _id: new ObjectId(String(order.listingId)),
        availability: "RESERVED",
        $or: [
          { reservedPaymentId: { $exists: false } },
          { reservedPaymentId: null },
        ],
      },
      {
        $set: {
          availability: "AVAILABLE",
          updatedAt: now,
        },
      },
    );
  }
}

/* -------------------------------------------------------
   MARK PAYMENT FAILED / EXPIRED
------------------------------------------------------- */

async function failPendingPayment(session: Stripe.Checkout.Session) {
  const paymentId = session.metadata?.paymentId;

  if (paymentId && ObjectId.isValid(paymentId)) {
    await markPaymentFailed(paymentId);
    return;
  }

  await failLegacyPendingOrder(session);
}

/* -------------------------------------------------------
   STRIPE WEBHOOK HANDLER
------------------------------------------------------- */

export async function handleStripeWebhook(rawBody: Buffer, signature: string) {
  const stripe = getStripe();

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is missing");
  }

  const event = stripe.webhooks.constructEvent(
    rawBody,
    signature,
    webhookSecret,
  );

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;

      if (session.metadata?.paymentId) {
        await completePaidPayment(session);
      } else {
        await completeLegacyPaidOrder(session);
      }

      break;
    }

    case "checkout.session.expired":
    case "checkout.session.async_payment_failed": {
      const session = event.data.object as Stripe.Checkout.Session;

      await failPendingPayment(session);

      break;
    }

    default:
      break;
  }

  return { received: true };
}

/* -------------------------------------------------------
   VERIFY CHECKOUT SESSION FOR LOGGED-IN BUYER
------------------------------------------------------- */

export async function getCheckoutSessionStatus(
  buyerId: string,
  sessionId: string,
) {
  if (!sessionId || sessionId.length > 255) {
    throw new PaymentServiceError("Invalid checkout session ID");
  }

  const session = await getStripe().checkout.sessions.retrieve(sessionId);

  const db = getDB();

  let orderId = "";
  let orderNumber = "";
  let buyerEmail = "";
  let productTitle = "";
  let amount = 0;
  let currency = "BDT";

  let paymentStatus: "PENDING" | "PAID" | "FAILED" = "PENDING";

  let orderStatus = "PENDING_PAYMENT";

  const paymentId = session.metadata?.paymentId;

  if (paymentId && ObjectId.isValid(paymentId)) {
    const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

    const paymentObjectId = new ObjectId(paymentId);

    const payment = await paymentsCollection.findOne({
      _id: paymentObjectId,
      buyerId,
    });

    if (!payment) {
      throw new PaymentServiceError("Payment not found", 404);
    }

    if (session.payment_status === "paid") {
      await completePaidPayment(session);
    } else if (session.status === "expired") {
      await markPaymentFailed(paymentId);
    }

    const updatedPayment = await paymentsCollection.findOne({
      _id: paymentObjectId,
      buyerId,
    });

    paymentStatus = getPaymentStatus(updatedPayment);

    orderId = paymentStatus === "PAID" ? paymentId : "";

    orderNumber =
      paymentStatus === "PAID" ? updatedPayment?.orderNumber || "" : "";

    buyerEmail =
      updatedPayment?.buyerEmail ||
      session.customer_details?.email ||
      session.customer_email ||
      "";

    productTitle = String(updatedPayment?.product?.title || "");

    amount = Number(
      updatedPayment?.totalAmount ?? updatedPayment?.unitPrice ?? 0,
    );

    currency = String(updatedPayment?.currency || "BDT").toUpperCase();

    if (paymentStatus === "PAID") {
      const order = await db.collection(COLLECTIONS.ORDERS).findOne({
        _id: paymentObjectId,
        buyerId,
      });

      orderStatus = order?.status || "CONFIRMED";
    } else if (paymentStatus === "FAILED") {
      orderStatus = "CANCELLED";
    }
  } else {
    // Compatibility for sessions created before the new payment flow.
    const legacyOrderId = session.metadata?.orderId;

    if (!legacyOrderId || !ObjectId.isValid(legacyOrderId)) {
      throw new PaymentServiceError("Payment not found", 404);
    }

    const ordersCollection = db.collection(COLLECTIONS.ORDERS);

    const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

    const legacyOrderObjectId = new ObjectId(legacyOrderId);

    const legacyOrder = await ordersCollection.findOne({
      _id: legacyOrderObjectId,
      buyerId,
    });

    const legacyPayment = await paymentsCollection.findOne({
      orderId: legacyOrderId,
      buyerId,
    });

    if (!legacyOrder && !legacyPayment) {
      throw new PaymentServiceError("Payment not found", 404);
    }

    if (session.payment_status === "paid") {
      await completeLegacyPaidOrder(session);
    } else if (session.status === "expired") {
      await failLegacyPendingOrder(session);
    }

    const updatedOrder = await ordersCollection.findOne({
      _id: legacyOrderObjectId,
      buyerId,
    });

    const updatedPayment = await paymentsCollection.findOne({
      orderId: legacyOrderId,
      buyerId,
    });

    paymentStatus =
      updatedOrder?.paymentStatus === "PAID" ||
      updatedPayment?.status === "PAID"
        ? "PAID"
        : updatedPayment?.status === "FAILED" || !updatedOrder
          ? "FAILED"
          : "PENDING";

    orderId = paymentStatus === "PAID" ? legacyOrderId : "";

    orderNumber =
      paymentStatus === "PAID" ? updatedOrder?.orderNumber || "" : "";

    buyerEmail =
      updatedOrder?.buyerEmail ||
      updatedPayment?.buyerEmail ||
      session.customer_details?.email ||
      session.customer_email ||
      "";

    productTitle = String(
      updatedOrder?.product?.title ||
        updatedOrder?.productTitle ||
        updatedPayment?.product?.title ||
        "",
    );

    amount = Number(
      updatedOrder?.totalAmount ??
        updatedOrder?.amount ??
        updatedPayment?.totalAmount ??
        updatedPayment?.unitPrice ??
        0,
    );

    currency = String(
      updatedOrder?.currency || updatedPayment?.currency || "BDT",
    ).toUpperCase();

    orderStatus =
      paymentStatus === "PAID"
        ? updatedOrder?.status || "CONFIRMED"
        : paymentStatus === "FAILED"
          ? "CANCELLED"
          : "PENDING_PAYMENT";
  }

  return {
    orderId,
    orderNumber,
    buyerEmail,
    productTitle,
    amount,
    currency,
    paymentStatus,
    orderStatus,
    stripeSessionStatus: session.status || "unknown",
    stripePaymentStatus: session.payment_status,
  };
}

/* -------------------------------------------------------
   CANCEL CHECKOUT WHEN BUYER RETURNS FROM STRIPE
------------------------------------------------------- */

export async function cancelCheckoutSession(
  buyerId: string,
  input: CancelCheckoutInput,
) {
  if (input?.paymentId && ObjectId.isValid(input.paymentId)) {
    const db = getDB();

    const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

    const paymentObjectId = new ObjectId(input.paymentId);

    const payment = await paymentsCollection.findOne({
      _id: paymentObjectId,
      buyerId,
    });

    if (!payment) {
      throw new PaymentServiceError("Payment attempt was not found", 404);
    }

    if (payment.status === "PENDING") {
      await prepareCheckoutForListing(buyerId, String(payment.listingId));
    }

    const updatedPayment = await paymentsCollection.findOne({
      _id: paymentObjectId,
      buyerId,
    });

    const status = getPaymentStatus(updatedPayment);

    return {
      paymentId: input.paymentId,
      paymentStatus: status,
      orderId: status === "PAID" ? input.paymentId : "",
      orderNumber: status === "PAID" ? updatedPayment?.orderNumber || "" : "",
    };
  }

  // Handle cancel URLs generated by the previous checkout version.
  if (input?.orderId && ObjectId.isValid(input.orderId)) {
    const db = getDB();

    const ordersCollection = db.collection(COLLECTIONS.ORDERS);

    const paymentsCollection = db.collection(COLLECTIONS.PAYMENTS);

    const orderObjectId = new ObjectId(input.orderId);

    const order = await ordersCollection.findOne({
      _id: orderObjectId,
      buyerId,
      status: "PENDING_PAYMENT",
      paymentStatus: "PENDING",
    });

    if (!order) {
      const existingPayment = await paymentsCollection.findOne({
        orderId: input.orderId,
        buyerId,
      });

      if (!existingPayment) {
        throw new PaymentServiceError("Checkout session was not found", 404);
      }

      return {
        paymentId: "",
        paymentStatus: getPaymentStatus(existingPayment),
        orderId: "",
        orderNumber: "",
      };
    }

    if (order.stripeCheckoutSessionId) {
      let session = await getStripe().checkout.sessions.retrieve(
        order.stripeCheckoutSessionId,
      );

      if (session.payment_status === "paid") {
        await completeLegacyPaidOrder(session);
      } else if (session.status === "open") {
        session = await getStripe().checkout.sessions.expire(session.id);

        if (session.status === "expired") {
          await failLegacyPendingOrder(session);
        }
      } else if (session.status === "expired") {
        await failLegacyPendingOrder(session);
      }
    } else {
      const now = new Date();

      await ordersCollection.deleteOne({
        _id: orderObjectId,
        buyerId,
        status: "PENDING_PAYMENT",
        paymentStatus: "PENDING",
      });

      await paymentsCollection.updateOne(
        { orderId: input.orderId, buyerId },
        {
          $set: {
            status: "FAILED",
            failedAt: now,
            updatedAt: now,
          },
        },
      );

      if (ObjectId.isValid(String(order.listingId))) {
        await db.collection(COLLECTIONS.LISTINGS).updateOne(
          {
            _id: new ObjectId(String(order.listingId)),
            availability: "RESERVED",
            $or: [
              { reservedPaymentId: { $exists: false } },
              { reservedPaymentId: null },
            ],
          },
          {
            $set: {
              availability: "AVAILABLE",
              updatedAt: now,
            },
          },
        );
      }
    }

    const updatedOrder = await ordersCollection.findOne({
      _id: orderObjectId,
      buyerId,
    });

    return {
      paymentId: "",
      paymentStatus: updatedOrder?.paymentStatus === "PAID" ? "PAID" : "FAILED",
      orderId: updatedOrder?.paymentStatus === "PAID" ? input.orderId : "",
      orderNumber:
        updatedOrder?.paymentStatus === "PAID" ? updatedOrder.orderNumber : "",
    };
  }

  throw new PaymentServiceError("Invalid checkout reference");
}
