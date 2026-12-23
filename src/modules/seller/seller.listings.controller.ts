import type { Request, Response } from "express";
import {
  createSellerListing,
  getSellerListings,
} from "./seller.listings.service.js";

export async function createSellerListingController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "You are not authenticated",
      });
    }

    if (req.authUser.role !== "SELLER") {
      return res.status(403).json({
        success: false,
        message: "Only sellers can create listings",
      });
    }

    if (req.authUser.sellerStatus !== "APPROVED") {
      return res.status(403).json({
        success: false,
        message: "Your seller account is not approved yet",
      });
    }

    const { title, description, categoryId, price, condition, location } =
      req.body;

    const imageFiles = req.files as Express.Multer.File[] | undefined;

    if (
      !title ||
      !description ||
      !categoryId ||
      price === undefined ||
      !condition ||
      !location
    ) {
      return res.status(400).json({
        success: false,
        message: "All listing fields are required",
      });
    }

    if (!imageFiles || imageFiles.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please upload at least one listing image",
      });
    }

    if (imageFiles.length > 5) {
      return res.status(400).json({
        success: false,
        message: "You can upload a maximum of 5 images",
      });
    }

    const listing = await createSellerListing(req.authUser.id, {
      title,
      description,
      categoryId,
      price: Number(price),
      condition,
      location,
      imageBuffers: imageFiles.map((file) => file.buffer),
    });

    return res.status(201).json({
      success: true,
      message: "Listing created successfully and sent for approval",
      data: listing,
    });
  } catch (error) {
    console.error("Create seller listing error:", error);

    const message =
      error instanceof Error ? error.message : "Failed to create listing";

    const badRequestMessages = [
      "Title, description and location are required",
      "Invalid category ID",
      "Price must be greater than zero",
      "Invalid listing condition",
      "Please upload between 1 and 5 images",
      "Selected category is not available",
    ];

    if (badRequestMessages.includes(message)) {
      return res.status(400).json({
        success: false,
        message,
      });
    }

    if (message === "Approved seller account not found") {
      return res.status(403).json({
        success: false,
        message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to create listing. Please try again.",
    });
  }
}

export async function getSellerListingsController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized access",
      });
    }

    if (req.authUser.role !== "SELLER") {
      return res.status(403).json({
        success: false,
        message: "Only sellers can access their listings",
      });
    }

    if (req.authUser.sellerStatus !== "APPROVED") {
      return res.status(403).json({
        success: false,
        message: "Your seller account is not approved",
      });
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

    const result = await getSellerListings(req.authUser.id, page, limit);

    return res.status(200).json({
      success: true,
      message: "Seller listings fetched successfully",
      data: result,
    });
  } catch (error) {
    console.error("Get seller listings error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch seller listings",
    });
  }
}