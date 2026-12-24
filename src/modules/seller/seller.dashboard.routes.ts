import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireApprovedSeller } from "../../middleware/role.middleware.js";

import { getSellerDashboardStatsController } from "./seller.dashboard.controller.js";

const router = Router();

router.get(
  "/stats",
  requireAuth,
  requireApprovedSeller,
  getSellerDashboardStatsController,
);

export default router;
