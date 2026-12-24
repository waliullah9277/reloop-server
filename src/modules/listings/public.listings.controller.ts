import type { Request, Response } from "express";

import {
  getPublicListingById,
  getPublicListings,
} from "./public.listings.service.js";

/* -------------------------------------------------------
   GET PUBLIC LISTINGS
------------------------------------------------------- */

export async function getPublicListingsController(req: Request, res: Response) {
  try {
    const result = await getPublicListings({
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      categoryId: req.query.categoryId,
      condition: req.query.condition,
      minPrice: req.query.minPrice,
      maxPrice: req.query.maxPrice,
      location: req.query.location,
      sort: req.query.sort,

      // Homepage featured listings
      featured: req.query.featured,
    });

    return res.status(200).json({
      success: true,
      message: "Public listings fetched successfully",
      data: result,
    });
  } catch (error) {
    console.error("Get public listings error:", error);

    const message =
      error instanceof Error ? error.message : "Failed to fetch listings";

    const badRequestMessages = [
      "Invalid category ID",
      "Invalid product condition",
      "Invalid minimum price",
      "Invalid maximum price",
      "Minimum price cannot exceed maximum price",
      "Location filter cannot exceed 100 characters",
    ];

    if (badRequestMessages.includes(message)) {
      return res.status(400).json({
        success: false,
        message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to fetch public listings",
    });
  }
}

/* -------------------------------------------------------
   GET PUBLIC LISTING DETAILS
------------------------------------------------------- */

export async function getPublicListingByIdController(
  req: Request,
  res: Response,
) {
  try {
    const result = await getPublicListingById(req.params.id);

    return res.status(200).json({
      success: true,
      message: "Product details fetched successfully",
      data: result,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch product";

    if (message === "Invalid listing ID") {
      return res.status(400).json({
        success: false,
        message,
      });
    }

    if (message === "Listing not found") {
      return res.status(404).json({
        success: false,
        message,
      });
    }

    console.error("Get public listing details error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch product details",
    });
  }
}
