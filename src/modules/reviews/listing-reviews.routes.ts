import { Router } from "express";

import { getListingReviewsController } from "./listing-reviews.controller.js";

const router = Router();

router.get("/:listingId/reviews", getListingReviewsController);

export default router;
