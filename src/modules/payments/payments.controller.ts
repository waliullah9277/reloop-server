import type { Request, Response } from "express";

import {
  cancelCheckoutSession,
  createCheckoutSession,
  prepareCheckoutForListing,
  getCheckoutSessionStatus,
  handleStripeWebhook,
  PaymentServiceError,
} from "./payments.service.js";

function handlePaymentError(error: unknown, res: Response, fallback: string) {
  if (error instanceof PaymentServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  console.error(fallback, error);

  return res.status(500).json({
    success: false,
    message:
      process.env.NODE_ENV === "production"
        ? fallback
        : error instanceof Error
          ? error.message
          : fallback,
  });
}

/* -------------------------------------------------------
   PREPARE CHECKOUT
------------------------------------------------------- */

export async function prepareCheckoutForListingController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to prepare checkout",
      });
    }

    const listingId = Array.isArray(req.params.listingId)
      ? req.params.listingId[0]
      : req.params.listingId;

    const result = await prepareCheckoutForListing(req.authUser.id, listingId);

    return res.status(200).json({
      success: true,
      message: "Checkout availability verified successfully",
      data: result,
    });
  } catch (error) {
    return handlePaymentError(error, res, "Failed to prepare checkout");
  }
}

/* -------------------------------------------------------
   CREATE STRIPE CHECKOUT SESSION
------------------------------------------------------- */

export async function createCheckoutSessionController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login before making payment",
      });
    }

    // The service reads the buyer's email directly from MongoDB.
    // Only two arguments are required.
    const result = await createCheckoutSession(req.authUser.id, req.body);

    return res.status(201).json({
      success: true,
      message: "Stripe checkout session created successfully",
      data: result,
    });
  } catch (error) {
    return handlePaymentError(
      error,
      res,
      "Failed to create Stripe checkout session",
    );
  }
}

/* -------------------------------------------------------
   GET STRIPE CHECKOUT SESSION STATUS
------------------------------------------------------- */

export async function checkoutSessionStatusController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to verify payment",
      });
    }

    const sessionId = Array.isArray(req.params.sessionId)
      ? req.params.sessionId[0]
      : req.params.sessionId;

    const result = await getCheckoutSessionStatus(req.authUser.id, sessionId);

    return res.status(200).json({
      success: true,
      message: "Payment status retrieved successfully",
      data: result,
    });
  } catch (error) {
    return handlePaymentError(error, res, "Failed to verify payment");
  }
}

/* -------------------------------------------------------
   CANCEL STRIPE CHECKOUT SESSION
------------------------------------------------------- */

export async function cancelCheckoutSessionController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to cancel checkout",
      });
    }

    const result = await cancelCheckoutSession(req.authUser.id, req.body || {});

    return res.status(200).json({
      success: true,
      message:
        result.paymentStatus === "PAID"
          ? "Payment was successful and your order has been placed"
          : "Checkout cancelled. No order was placed",
      data: result,
    });
  } catch (error) {
    return handlePaymentError(error, res, "Failed to cancel checkout session");
  }
}

/* -------------------------------------------------------
   STRIPE WEBHOOK
------------------------------------------------------- */

export async function stripeWebhookController(req: Request, res: Response) {
  try {
    const signature = req.headers["stripe-signature"];

    if (!signature || Array.isArray(signature)) {
      return res.status(400).json({
        success: false,
        message: "Stripe signature is missing",
      });
    }

    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Invalid webhook body",
      });
    }

    const result = await handleStripeWebhook(req.body, signature);

    return res.status(200).json(result);
  } catch (error) {
    console.error("Stripe webhook error:", error);

    return res.status(400).json({
      success: false,
      message: "Stripe webhook verification failed",
    });
  }
}
