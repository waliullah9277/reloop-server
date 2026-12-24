import { Router } from "express";

import {
  addToWishlistController,
  getMyWishlistController,
  removeFromWishlistController,
} from "./wishlist.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);

router.get("/", getMyWishlistController);
router.post("/:listingId", addToWishlistController);
router.delete("/:listingId", removeFromWishlistController);

export default router;
