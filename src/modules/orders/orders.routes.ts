import { Router } from "express";

import {
  createOrderController,
  getMyOrdersController,
  getOrderByIdController,
  markOrderAsDeliveredController,
} from "./orders.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);

router.post("/", createOrderController);
router.get("/my-orders", getMyOrdersController);

// This route must be declared before /:orderId.
router.patch("/:orderId/delivered", markOrderAsDeliveredController);

router.get("/:orderId", getOrderByIdController);

export default router;
