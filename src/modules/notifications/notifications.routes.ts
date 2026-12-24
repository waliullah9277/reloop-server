import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";

import {
  getMyNotificationsController,
  getUnreadNotificationCountController,
  markAllNotificationsAsReadController,
  markNotificationAsReadController,
} from "./notifications.controller.js";

const router = Router();

// All notification endpoints require authentication.
router.use(requireAuth);

// Fixed routes before dynamic notification ID routes.
router.get("/unread-count", getUnreadNotificationCountController);

router.get("/", getMyNotificationsController);

router.patch("/read-all", markAllNotificationsAsReadController);

router.patch("/:notificationId/read", markNotificationAsReadController);

export default router;
