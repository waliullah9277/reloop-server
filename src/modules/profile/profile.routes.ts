import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { uploadProfileImage } from "../../middleware/profile-image-upload.middleware.js";

import { uploadRegistrationProfileImageController } from "./profile-image.controller.js";

const router = Router();

// Registration creates the account first.
// Image upload is only allowed for the authenticated account.
router.patch(
  "/image",
  requireAuth,
  uploadProfileImage,
  uploadRegistrationProfileImageController,
);

export default router;
