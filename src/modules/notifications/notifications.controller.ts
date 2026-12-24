import type { Request, Response } from "express";

import {
  NotificationServiceError,
  getMyNotifications,
  getUnreadNotificationCount,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "./notifications.service.js";

function getStatusCode(error: unknown) {
  return error instanceof NotificationServiceError ? error.statusCode : 500;
}

function getMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

// ==========================================
// GET MY NOTIFICATIONS
// ==========================================

export async function getMyNotificationsController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const result = await getMyNotifications(
      req.authUser.id,
      req.query.page,
      req.query.limit,
    );

    return res.status(200).json({
      success: true,
      message: "Notifications retrieved successfully",
      data: result.notifications,
      unreadCount: result.unreadCount,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Get notifications error:", error);

    return res.status(getStatusCode(error)).json({
      success: false,
      message: getMessage(error),
    });
  }
}

// ==========================================
// GET UNREAD COUNT
// ==========================================

export async function getUnreadNotificationCountController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const result = await getUnreadNotificationCount(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "Unread notification count retrieved successfully",
      data: result,
    });
  } catch (error) {
    console.error("Get unread notification count error:", error);

    return res.status(getStatusCode(error)).json({
      success: false,
      message: getMessage(error),
    });
  }
}

// ==========================================
// MARK SINGLE NOTIFICATION AS READ
// ==========================================

export async function markNotificationAsReadController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const notificationId = req.params.notificationId;

    if (typeof notificationId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID",
      });
    }

    const notification = await markNotificationAsRead(
      req.authUser.id,
      notificationId,
    );

    return res.status(200).json({
      success: true,
      message: "Notification marked as read",
      data: notification,
    });
  } catch (error) {
    console.error("Mark notification as read error:", error);

    return res.status(getStatusCode(error)).json({
      success: false,
      message: getMessage(error),
    });
  }
}

// ==========================================
// MARK ALL NOTIFICATIONS AS READ
// ==========================================

export async function markAllNotificationsAsReadController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const result = await markAllNotificationsAsRead(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "All notifications marked as read",
      data: result,
    });
  } catch (error) {
    console.error("Mark all notifications as read error:", error);

    return res.status(getStatusCode(error)).json({
      success: false,
      message: getMessage(error),
    });
  }
}
