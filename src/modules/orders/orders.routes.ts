import { Router } from "express";

import {
  createOrderController,
  getMyOrdersController,
  getOrderByIdController,
} from "./orders.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);

router.post("/", createOrderController);
router.get("/my-orders", getMyOrdersController);
router.get("/:orderId", getOrderByIdController);

export default router;
