import { Router } from "express";

import {
  getSellerOrdersController,
  getOrderByIdController,
  updateSellerOrderStatusController,
} from "./orders.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireApprovedSeller } from "../../middleware/role.middleware.js";

const router = Router();

router.use(requireAuth, requireApprovedSeller);

router.get("/", getSellerOrdersController);
router.get("/:orderId", getOrderByIdController);
router.patch("/:orderId/status", updateSellerOrderStatusController);

export default router;
