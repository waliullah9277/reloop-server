import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { uploadMultipleImages } from "../../middleware/upload.middleware.js";

import {
  createSellerListingController,
  getSellerListingsController,
  updateSellerListingController,
  deleteSellerListingController,
} from "./seller.listings.controller.js";

const router = Router();

router.use(requireAuth, authorizeRoles("SELLER"));

router.get("/", getSellerListingsController);

router.post("/", uploadMultipleImages, createSellerListingController);

router.patch("/:id", uploadMultipleImages, updateSellerListingController);

router.delete("/:id", deleteSellerListingController);

export default router;
