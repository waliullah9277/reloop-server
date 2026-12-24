import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { uploadSellerProfileFiles } from "../../middleware/seller-profile-upload.middleware.js";

import {
  getSellerProfileController,
  updateSellerProfileController,
} from "./seller.profile.controller.js";

const router = Router();

router.use(requireAuth, authorizeRoles("SELLER"));

router.get("/", getSellerProfileController);

router.patch("/", uploadSellerProfileFiles, updateSellerProfileController);

export default router;
