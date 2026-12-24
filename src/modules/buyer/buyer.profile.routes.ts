import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { uploadBuyerProfileImage } from "../../middleware/buyer-profile-upload.middleware.js";

import {
  getBuyerProfileController,
  updateBuyerProfileController,
} from "./buyer.profile.controller.js";

const router = Router();

// Only authenticated USER accounts can use this profile API.
router.use(requireAuth, authorizeRoles("USER"));

router.get("/", getBuyerProfileController);

router.patch("/", uploadBuyerProfileImage, updateBuyerProfileController);

export default router;
