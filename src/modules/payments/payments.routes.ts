import { Router } from "express";

import {
  cancelCheckoutSessionController,
  createCheckoutSessionController,
  prepareCheckoutForListingController,
  checkoutSessionStatusController,
} from "./payments.controller.js";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

const router = Router();

// All payment routes require authentication.
router.use(requireAuth);

// Both buyers and approved sellers can purchase products.
router.use(authorizeRoles("USER", "SELLER"));

// Verify listing availability and close previous unpaid checkout sessions.
router.post("/prepare/:listingId", prepareCheckoutForListingController);

// Create Stripe Checkout Session.
router.post("/checkout-session", createCheckoutSessionController);

// Verify Stripe payment status.
router.get("/session/:sessionId", checkoutSessionStatusController);

// Cancel an unpaid checkout session.
router.post("/cancel-session", cancelCheckoutSessionController);

export default router;
