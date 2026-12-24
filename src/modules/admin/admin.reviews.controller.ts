import type { Request, Response } from "express";

import {
  deleteAdminReview,
  getAdminReviewById,
  getAdminReviews,
  getAdminReviewsSummary,
  AdminReviewServiceError,
} from "./admin.reviews.service.js";

function getReviewId(req: Request) {
  const reviewId = req.params.reviewId;

  return Array.isArray(reviewId) ? reviewId[0] : reviewId;
}

function handleAdminReviewError(
  error: unknown,
  res: Response,
  fallback: string,
) {
  if (error instanceof AdminReviewServiceError) {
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

/* ADMIN: GET ALL REVIEWS */

export async function getAdminReviewsController(req: Request, res: Response) {
  try {
    const result = await getAdminReviews({
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      rating: req.query.rating,
    });

    return res.status(200).json({
      success: true,
      message: "Reviews retrieved successfully",
      data: result.reviews,
      pagination: result.pagination,
    });
  } catch (error) {
    return handleAdminReviewError(error, res, "Failed to retrieve reviews");
  }
}

/* ADMIN: GET REVIEW SUMMARY */

export async function getAdminReviewsSummaryController(
  _req: Request,
  res: Response,
) {
  try {
    const result = await getAdminReviewsSummary();

    return res.status(200).json({
      success: true,
      message: "Review summary retrieved successfully",
      data: result,
    });
  } catch (error) {
    return handleAdminReviewError(
      error,
      res,
      "Failed to retrieve review summary",
    );
  }
}

/* ADMIN: GET SINGLE REVIEW */

export async function getAdminReviewByIdController(
  req: Request,
  res: Response,
) {
  try {
    const reviewId = getReviewId(req);

    if (!reviewId) {
      return res.status(400).json({
        success: false,
        message: "Review ID is required",
      });
    }

    const review = await getAdminReviewById(reviewId);

    return res.status(200).json({
      success: true,
      message: "Review details retrieved successfully",
      data: review,
    });
  } catch (error) {
    return handleAdminReviewError(
      error,
      res,
      "Failed to retrieve review details",
    );
  }
}

/* ADMIN: DELETE REVIEW */

export async function deleteAdminReviewController(req: Request, res: Response) {
  try {
    const reviewId = getReviewId(req);

    if (!reviewId) {
      return res.status(400).json({
        success: false,
        message: "Review ID is required",
      });
    }

    const result = await deleteAdminReview(reviewId);

    return res.status(200).json({
      success: true,
      message: "Review deleted successfully",
      data: result,
    });
  } catch (error) {
    return handleAdminReviewError(error, res, "Failed to delete review");
  }
}
