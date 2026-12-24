import type { Request, Response } from "express";

import {
  createReview,
  getMyReviews,
  getOrderReviewStatus,
  getSellerReviews,
  ReviewServiceError,
} from "./reviews.service.js";

function handleReviewError(error: unknown, res: Response, fallback: string) {
  if (error instanceof ReviewServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  console.error(fallback, error);

  return res.status(500).json({
    success: false,
    message: fallback,
  });
}

function getOrderId(req: Request) {
  return Array.isArray(req.params.orderId)
    ? req.params.orderId[0]
    : req.params.orderId;
}

function getSellerId(req: Request) {
  return Array.isArray(req.params.sellerId)
    ? req.params.sellerId[0]
    : req.params.sellerId;
}

/* BUYER: CREATE REVIEW */

export async function createReviewController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to submit a review",
      });
    }

    const review = await createReview(req.authUser.id, req.body);

    return res.status(201).json({
      success: true,
      message: "Your review has been submitted successfully",
      data: review,
    });
  } catch (error) {
    return handleReviewError(error, res, "Failed to submit review");
  }
}

/* BUYER: GET MY REVIEWS */

export async function getMyReviewsController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to view your reviews",
      });
    }

    const result = await getMyReviews(
      req.authUser.id,
      req.query.page,
      req.query.limit,
    );

    return res.status(200).json({
      success: true,
      message: "Your reviews fetched successfully",
      data: result,
    });
  } catch (error) {
    return handleReviewError(error, res, "Failed to fetch your reviews");
  }
}

/* BUYER: CHECK ORDER REVIEW STATUS */

export async function getOrderReviewStatusController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to view review status",
      });
    }

    const result = await getOrderReviewStatus(req.authUser.id, getOrderId(req));

    return res.status(200).json({
      success: true,
      message: "Order review status fetched successfully",
      data: result,
    });
  } catch (error) {
    return handleReviewError(error, res, "Failed to fetch review status");
  }
}

/* PUBLIC: GET SELLER RATING & REVIEWS */

export async function getSellerReviewsController(req: Request, res: Response) {
  try {
    const result = await getSellerReviews(
      getSellerId(req),
      req.query.page,
      req.query.limit,
    );

    return res.status(200).json({
      success: true,
      message: "Seller reviews fetched successfully",
      data: result,
    });
  } catch (error) {
    return handleReviewError(error, res, "Failed to fetch seller reviews");
  }
}
