import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { uploadMultipleImages } from "../../middleware/upload.middleware.js";

import {
  createSellerListingController,
  getSellerListingsController,
} from "./seller.listings.controller.js";

const router = Router();

// Get logged-in seller's listings
router.get(
  "/",
  requireAuth,
  authorizeRoles("SELLER"),
  getSellerListingsController,
);

// Create a new listing
router.post(
  "/",
  requireAuth,
  authorizeRoles("SELLER"),
  uploadMultipleImages,
  createSellerListingController,
);

export default router;
