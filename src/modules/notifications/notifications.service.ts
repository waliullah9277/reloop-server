import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

export class NotificationServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "NotificationServiceError";
    this.statusCode = statusCode;
  }
}

export type NotificationInput = {
  userId: string;
  type: string;
  title: string;
  message: string;
  href?: string;
  entityId?: string;
  eventKey?: string;
};

export type NotificationRecord = {
  _id?: ObjectId;
  userId: string;
  type: string;
  title: string;
  message: string;
  href: string;
  entityId: string | null;
  eventKey?: string;
  isRead: boolean;
  createdAt: Date;
  updatedAt: Date;
  readAt: Date | null;
};

const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 10;

let notificationIndexesPromise: Promise<void> | null = null;

// ==========================================
// HELPERS
// ==========================================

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

function formatNotification(notification: NotificationRecord) {
  return {
    id: notification._id?.toString() || "",
    type: notification.type,
    title: notification.title,
    message: notification.message,
    href: notification.href || "",
    entityId: notification.entityId || null,
    isRead: notification.isRead === true,
    createdAt: notification.createdAt || null,
    readAt: notification.readAt || null,
  };
}

function validateUserId(userId: string) {
  if (!userId || !userId.trim()) {
    throw new NotificationServiceError("Authenticated user is required", 401);
  }
}

async function ensureNotificationIndexes() {
  if (!notificationIndexesPromise) {
    const db = getDB();
    const collection = db.collection(COLLECTIONS.NOTIFICATIONS);

    notificationIndexesPromise = Promise.all([
      collection.createIndex(
        {
          userId: 1,
          createdAt: -1,
        },
        {
          name: "notification_user_created_at",
        },
      ),

      collection.createIndex(
        {
          userId: 1,
          eventKey: 1,
        },
        {
          name: "notification_user_event_unique",
          unique: true,
          partialFilterExpression: {
            eventKey: {
              $type: "string",
            },
          },
        },
      ),
    ])
      .then(() => undefined)
      .catch((error) => {
        notificationIndexesPromise = null;
        throw error;
      });
  }

  await notificationIndexesPromise;
}

// ==========================================
// CREATE NOTIFICATION
// Used by order, payment, application and
// listing workflows.
// ==========================================

export async function createNotification(input: NotificationInput) {
  validateUserId(input.userId);

  const type = String(input.type || "")
    .trim()
    .toUpperCase();
  const title = String(input.title || "").trim();
  const message = String(input.message || "").trim();
  const href = String(input.href || "").trim();
  const eventKey = String(input.eventKey || "").trim();

  if (!type || type.length > 80) {
    throw new NotificationServiceError("Invalid notification type");
  }

  if (!title || title.length > 120) {
    throw new NotificationServiceError(
      "Notification title must be between 1 and 120 characters",
    );
  }

  if (!message || message.length > 500) {
    throw new NotificationServiceError(
      "Notification message must be between 1 and 500 characters",
    );
  }

  if (href && (!href.startsWith("/") || href.startsWith("//"))) {
    throw new NotificationServiceError(
      "Notification link must be a local application path",
    );
  }

  if (eventKey.length > 200) {
    throw new NotificationServiceError("Notification event key is too long");
  }

  const db = getDB();
  const collection = db.collection<NotificationRecord>(
    COLLECTIONS.NOTIFICATIONS,
  );

  await ensureNotificationIndexes();

  const now = new Date();

  const notification: NotificationRecord = {
    userId: input.userId,
    type,
    title,
    message,
    href,
    entityId: input.entityId ? String(input.entityId) : null,
    isRead: false,
    createdAt: now,
    updatedAt: now,
    readAt: null,
    ...(eventKey ? { eventKey } : {}),
  };

  if (eventKey) {
    // Unique userId + eventKey prevents duplicate
    // notifications from repeated webhook events.
    await collection.updateOne(
      {
        userId: input.userId,
        eventKey,
      },
      {
        $setOnInsert: notification,
      },
      {
        upsert: true,
      },
    );

    return;
  }

  await collection.insertOne(notification);
}

// ==========================================
// GET MY NOTIFICATIONS
// ==========================================

export async function getMyNotifications(
  userId: string,
  pageValue: unknown = 1,
  limitValue: unknown = DEFAULT_LIMIT,
) {
  validateUserId(userId);

  await ensureNotificationIndexes();

  const db = getDB();
  const collection = db.collection<NotificationRecord>(
    COLLECTIONS.NOTIFICATIONS,
  );

  const { page, limit, skip } = getPagination(pageValue, limitValue);

  const query = { userId };

  const [notifications, total, unreadCount] = await Promise.all([
    collection
      .find(query)
      .sort({
        createdAt: -1,
      })
      .skip(skip)
      .limit(limit)
      .toArray(),

    collection.countDocuments(query),

    collection.countDocuments({
      userId,
      isRead: {
        $ne: true,
      },
    }),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    notifications: notifications.map(formatNotification),

    unreadCount,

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
// GET UNREAD NOTIFICATION COUNT
// ==========================================

export async function getUnreadNotificationCount(userId: string) {
  validateUserId(userId);

  const db = getDB();

  const unreadCount = await db
    .collection(COLLECTIONS.NOTIFICATIONS)
    .countDocuments({
      userId,
      isRead: {
        $ne: true,
      },
    });

  return {
    unreadCount,
  };
}

// ==========================================
// MARK SINGLE NOTIFICATION AS READ
// ==========================================

export async function markNotificationAsRead(
  userId: string,
  notificationId: string,
) {
  validateUserId(userId);

  if (!ObjectId.isValid(notificationId)) {
    throw new NotificationServiceError("Invalid notification ID");
  }

  const db = getDB();

  const collection = db.collection<NotificationRecord>(
    COLLECTIONS.NOTIFICATIONS,
  );

  const objectId = new ObjectId(notificationId);

  const existing = await collection.findOne({
    _id: objectId,
    userId,
  });

  if (!existing) {
    throw new NotificationServiceError("Notification not found", 404);
  }

  if (existing.isRead !== true) {
    const now = new Date();

    await collection.updateOne(
      {
        _id: objectId,
        userId,
        isRead: {
          $ne: true,
        },
      },
      {
        $set: {
          isRead: true,
          readAt: now,
          updatedAt: now,
        },
      },
    );
  }

  const updated = await collection.findOne({
    _id: objectId,
    userId,
  });

  if (!updated) {
    throw new NotificationServiceError("Notification could not be loaded", 404);
  }

  return formatNotification(updated);
}

// ==========================================
// MARK ALL NOTIFICATIONS AS READ
// ==========================================

export async function markAllNotificationsAsRead(userId: string) {
  validateUserId(userId);

  const db = getDB();

  const collection = db.collection(COLLECTIONS.NOTIFICATIONS);

  const now = new Date();

  const result = await collection.updateMany(
    {
      userId,
      isRead: {
        $ne: true,
      },
    },
    {
      $set: {
        isRead: true,
        readAt: now,
        updatedAt: now,
      },
    },
  );

  return {
    markedAsRead: result.modifiedCount,
  };
}
