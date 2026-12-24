import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

import {
  createNotification,
  type NotificationInput,
} from "./notifications.service.js";

export type NotificationEventInput = Omit<NotificationInput, "userId">;

// ==========================================
// SAFE NOTIFICATION
// Notification error must not break the
// original business operation.
// ==========================================

export async function notifyUserSafely(input: NotificationInput) {
  if (!input.userId || !String(input.userId).trim()) {
    return;
  }

  try {
    await createNotification(input);
  } catch (error) {
    console.error("Notification dispatch failed:", error);
  }
}

// ==========================================
// NOTIFY ALL ACTIVE ADMINS
// ==========================================

export async function notifyAdminsSafely(input: NotificationEventInput) {
  try {
    const db = getDB();

    const admins = await db
      .collection(COLLECTIONS.USERS)
      .find(
        {
          role: "ADMIN",
          isBanned: { $ne: true },
        },
        {
          projection: {
            _id: 1,
            id: 1,
          },
        },
      )
      .toArray();

    await Promise.all(
      admins.map(async (admin) => {
        const adminId = String(admin.id || admin._id?.toString() || "");

        if (!adminId) return;

        await notifyUserSafely({
          ...input,
          userId: adminId,

          ...(input.eventKey
            ? {
                eventKey: `${input.eventKey}-admin-${adminId}`,
              }
            : {}),
        });
      }),
    );
  } catch (error) {
    console.error("Admin notification dispatch failed:", error);
  }
}

// ==========================================
// PAID ORDER NOTIFICATIONS
// Called from Stripe webhook and checkout
// verification endpoint.
// ==========================================

export async function notifyPaidOrderSafely(orderId: string) {
  if (!ObjectId.isValid(orderId)) {
    return;
  }

  try {
    const db = getDB();

    const order = await db.collection(COLLECTIONS.ORDERS).findOne({
      _id: new ObjectId(orderId),
      paymentStatus: "PAID",
    });

    if (!order) return;

    const id = order._id.toString();

    const orderNumber = String(order.orderNumber || id.slice(-8));

    const productTitle = String(order.product?.title || "your product");

    const amount = Number(order.totalAmount || 0);

    const currency = String(order.currency || "BDT").toUpperCase();

    const notices: Promise<void>[] = [];

    // Buyer notification
    if (order.buyerId) {
      notices.push(
        notifyUserSafely({
          userId: String(order.buyerId),
          type: "PAYMENT_SUCCESS",
          title: "Payment successful",
          message: `Your payment for ${productTitle} was successful. Order ${orderNumber} is confirmed.`,
          href: `/dashboard/buyer/orders/${id}`,
          entityId: id,
          eventKey: `paid-order-${id}-buyer`,
        }),
      );
    }

    // Seller notification
    if (order.sellerId) {
      notices.push(
        notifyUserSafely({
          userId: String(order.sellerId),
          type: "NEW_SALE",
          title: "You made a sale",
          message: `A buyer purchased ${productTitle} for ${amount.toLocaleString("en-BD")} ${currency}.`,
          href: "/dashboard/seller/orders",
          entityId: id,
          eventKey: `paid-order-${id}-seller`,
        }),
      );
    }

    await Promise.all(notices);
  } catch (error) {
    console.error("Paid order notification dispatch failed:", error);
  }
}
