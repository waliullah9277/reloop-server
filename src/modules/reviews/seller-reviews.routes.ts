import { Router } from "express";

import { getSellerReviewsController } from "./reviews.controller.js";

const router = Router();

router.get("/:sellerId/reviews", getSellerReviewsController);

export default router;
