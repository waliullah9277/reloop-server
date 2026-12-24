import type { Request, Response } from "express";

import {
  getListingReviews,
  ListingReviewsError,
} from "./listing-reviews.service.js";

export async function getListingReviewsController(req: Request, res: Response) {
  try {
    const listingId = Array.isArray(req.params.listingId)
      ? req.params.listingId[0]
      : req.params.listingId;

    const result = await getListingReviews(
      listingId,
      req.query.page,
      req.query.limit,
    );

    return res.status(200).json({
      success: true,
      message: "Product reviews fetched successfully",
      data: result,
    });
  } catch (error) {
    if (error instanceof ListingReviewsError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Get listing reviews error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch product reviews",
    });
  }
}
