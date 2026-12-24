import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import {
  getAdminOrderByIdController,
  getAdminOrdersController,
  getAdminOrdersSummaryController,
  getAdminPaymentByIdController,
  getAdminPaymentsController,
  refundAdminPaymentController,
} from "./admin.orders.controller.js";

const router = Router();

// Every order/payment administration endpoint is ADMIN-only.
router.use(requireAuth, authorizeRoles("ADMIN"));

// Keep fixed paths above the /:orderId route.
router.get("/summary", getAdminOrdersSummaryController);

router.get("/payments", getAdminPaymentsController);
router.get("/payments/:paymentId", getAdminPaymentByIdController);
router.patch("/payments/:paymentId/refund", refundAdminPaymentController);

router.get("/", getAdminOrdersController);
router.get("/:orderId", getAdminOrderByIdController);

export default router;
