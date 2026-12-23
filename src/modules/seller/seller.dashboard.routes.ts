import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { getSellerDashboardStatsController } from "./seller.dashboard.controller.js";

const router = Router();

router.get(
  "/stats",
  requireAuth,
  authorizeRoles("SELLER"),
  getSellerDashboardStatsController,
);

export default router;
