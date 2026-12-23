import { Router } from "express";

import { getActiveCategoriesController } from "./public.categories.controller.js";

const router = Router();

// Public route - no authentication required.
router.get("/active", getActiveCategoriesController);

export default router;
