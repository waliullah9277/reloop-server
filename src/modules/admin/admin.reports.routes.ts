import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { getAdminReportsController } from "./admin.reports.controller.js";

const router = Router();

router.get(
  "/",
  requireAuth,
  authorizeRoles("ADMIN"),
  getAdminReportsController,
);

export default router;
