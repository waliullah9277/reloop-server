import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import {
  deleteAdminReviewController,
  getAdminReviewByIdController,
  getAdminReviewsController,
  getAdminReviewsSummaryController,
} from "./admin.reviews.controller.js";

const router = Router();

// All review management endpoints are ADMIN-only.
router.use(requireAuth, authorizeRoles("ADMIN"));

// Keep the summary route before the dynamic review ID route.
router.get("/summary", getAdminReviewsSummaryController);

router.get("/", getAdminReviewsController);
router.get("/:reviewId", getAdminReviewByIdController);
router.delete("/:reviewId", deleteAdminReviewController);

export default router;
