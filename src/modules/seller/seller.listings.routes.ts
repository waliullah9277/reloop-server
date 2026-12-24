import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireApprovedSeller } from "../../middleware/role.middleware.js";

import { uploadMultipleImages } from "../../middleware/upload.middleware.js";

import {
  createSellerListingController,
  getSellerListingsController,
  updateSellerListingController,
  deleteSellerListingController,
} from "./seller.listings.controller.js";

const router = Router();

// All seller listing APIs require an approved seller account.
router.use(requireAuth, requireApprovedSeller);

router.get("/", getSellerListingsController);

router.post("/", uploadMultipleImages, createSellerListingController);

router.patch("/:id", uploadMultipleImages, updateSellerListingController);

router.delete("/:id", deleteSellerListingController);

export default router;
