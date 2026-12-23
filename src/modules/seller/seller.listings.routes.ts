import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { uploadMultipleImages } from "../../middleware/upload.middleware.js";

import { createSellerListingController } from "./seller.listings.controller.js";

const router = Router();

// All listing routes require approved seller authentication.
router.post(
  "/",
  requireAuth,
  authorizeRoles("SELLER"),
  uploadMultipleImages,
  createSellerListingController,
);

export default router;
