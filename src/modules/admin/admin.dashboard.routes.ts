import { Router } from "express";
import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";
import { getAdminDashboardStatsController } from "./admin.dashboard.controller.js";

const router = Router();

router.get(
  "/stats",
  requireAuth,
  authorizeRoles("ADMIN"),
  getAdminDashboardStatsController,
);

export default router;

