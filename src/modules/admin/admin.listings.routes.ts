import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import {
  getAdminListingsController,
  getAdminListingByIdController,
  updateAdminListingStatusController,
} from "./admin.listings.controller.js";

const router = Router();

// All routes require ADMIN authentication.
router.use(requireAuth, authorizeRoles("ADMIN"));

// GET all listings with filters and pagination
router.get("/", getAdminListingsController);

// GET single listing details
router.get("/:id", getAdminListingByIdController);

// APPROVE or REJECT listing
router.patch("/:id/status", updateAdminListingStatusController);

export default router;
