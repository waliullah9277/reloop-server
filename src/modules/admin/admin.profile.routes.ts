import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { uploadAdminProfileImage } from "../../middleware/admin-profile-upload.middleware.js";

import {
  getAdminProfileController,
  updateAdminProfileController,
} from "./admin.profile.controller.js";

const router = Router();

router.use(requireAuth, authorizeRoles("ADMIN"));

router.get("/", getAdminProfileController);

router.patch("/", uploadAdminProfileImage, updateAdminProfileController);

export default router;
