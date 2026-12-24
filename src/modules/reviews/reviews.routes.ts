import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";

import {
  createReviewController,
  getMyReviewsController,
  getOrderReviewStatusController,
} from "./reviews.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/my-reviews", getMyReviewsController);
router.get("/order/:orderId/status", getOrderReviewStatusController);
router.post("/", createReviewController);

export default router;
