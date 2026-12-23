import { Router } from "express";

import {
  getPublicListingsController,
  getPublicListingByIdController,
} from "./public.listings.controller.js";

const router = Router();

// Public marketplace listings
router.get("/", getPublicListingsController);

// Public product details
router.get("/:id", getPublicListingByIdController);

export default router;
