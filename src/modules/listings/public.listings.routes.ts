import { Router } from "express";

import { getPublicListingsController } from "./public.listings.controller.js";

const router = Router();

// Public route - no authentication required.
router.get("/", getPublicListingsController);

export default router;
