import { Router } from "express";

import {
  getMyOrdersController,
  getOrderByIdController,
  markOrderAsDeliveredController,
} from "./orders.controller.js";

import { getBuyerDashboardOverviewController } from "./buyer-dashboard.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);

// Buyer Dashboard Overview.
// Keep this before /:orderId to prevent route conflict.
router.get("/dashboard", getBuyerDashboardOverviewController);

// Buyer Orders
router.get("/my-orders", getMyOrdersController);

// Mark order as delivered.
router.patch("/:orderId/delivered", markOrderAsDeliveredController);

// Order details.
router.get("/:orderId", getOrderByIdController);

export default router;
