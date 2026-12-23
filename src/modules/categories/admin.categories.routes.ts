import { Router } from "express";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

import { uploadSingleImage } from "../../middleware/upload.middleware.js";

import {
  createCategoryController,
  getCategoriesController,
  getCategoryByIdController,
  updateCategoryController,
  updateCategoryStatusController,
  deleteCategoryController,
} from "./admin.categories.controller.js";

const router = Router();

// All routes require ADMIN authentication.
router.use(requireAuth, authorizeRoles("ADMIN"));

// GET all categories
router.get("/", getCategoriesController);

// GET single category
router.get("/:id", getCategoryByIdController);

// CREATE category
router.post("/", uploadSingleImage, createCategoryController);

// UPDATE category
router.patch("/:id", uploadSingleImage, updateCategoryController);

// ACTIVATE / DEACTIVATE category
router.patch("/:id/status", updateCategoryStatusController);

// DELETE category
router.delete("/:id", deleteCategoryController);

export default router;
