import type { Request, Response } from "express";

import { notifyAdminsSafely } from "../notifications/notifications.events.js";

import {
  createSellerListing,
  getSellerListings,
  updateSellerListing,
  deleteSellerListing,
} from "./seller.listings.service.js";

function getListingMutationStatus(message: string): number {
  const normalized = message.toLowerCase();

  if (normalized.includes("not found") || normalized.includes("unauthorized")) {
    return 404;
  }

  if (normalized === "invalid listing id") {
    return 400;
  }

  if (
    normalized.includes("removed listing") ||
    normalized.includes("reserved") ||
    normalized.includes("sold") ||
    normalized.includes("history") ||
    normalized.includes("already been removed") ||
    normalized.includes("already removed") ||
    normalized.includes("changed while") ||
    normalized.includes("changed or became")
  ) {
    return 409;
  }

  const validationMessages = [
    "all required fields must be provided",
    "invalid category",
    "price must be greater than zero",
    "invalid product condition",
    "at least one product image is required",
    "you can upload a maximum of 5 images",
    "selected category is not available",
    "invalid image selection",
  ];

  if (validationMessages.some((item) => normalized.includes(item))) {
    return 400;
  }

  return 500;
}

// ==========================================
// SELLER: CREATE LISTING
// ==========================================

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

    // Notify admins that a listing needs moderation.
    await notifyAdminsSafely({
      type: "LISTING_SUBMITTED",
      title: "New listing needs review",
      message: `A new listing, ${listing.title}, has been submitted for approval.`,
      href: "/dashboard/admin/listings",
      entityId: listing.id,
      eventKey: `listing-${listing.id}-submitted`,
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

// ==========================================
// SELLER: GET MY LISTINGS
// ==========================================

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

// ==========================================
// SELLER: UPDATE LISTING
// ==========================================

export async function updateSellerListingController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    if (req.authUser.role !== "SELLER") {
      return res.status(403).json({
        success: false,
        message: "Only sellers can update their listings",
      });
    }

    if (req.authUser.sellerStatus !== "APPROVED") {
      return res.status(403).json({
        success: false,
        message: "Your seller account is not approved",
      });
    }

    const files = (req.files as Express.Multer.File[]) || [];

    let keepImageIds: string[];

    try {
      const parsed = JSON.parse(req.body.keepImageIds || "[]");

      if (
        !Array.isArray(parsed) ||
        !parsed.every((id: unknown) => typeof id === "string")
      ) {
        throw new Error("Invalid image selection");
      }

      keepImageIds = parsed;
    } catch {
      return res.status(400).json({
        success: false,
        message: "Invalid image selection",
      });
    }

    const updatedListing = await updateSellerListing(
      req.authUser.id,
      String(req.params.id),
      {
        title: String(req.body.title || ""),
        description: String(req.body.description || ""),
        categoryId: String(req.body.categoryId || ""),
        price: Number(req.body.price),
        condition: req.body.condition,
        location: String(req.body.location || ""),
        keepImageIds,
        imageBuffers: files.map((file) => file.buffer),
      },
    );

    return res.status(200).json({
      success: true,
      message: "Listing updated successfully and sent for approval",
      data: updatedListing,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update listing";

    const statusCode = getListingMutationStatus(message);

    if (statusCode === 500) {
      console.error("Update seller listing error:", error);
    }

    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Failed to update listing. Please try again."
          : message,
    });
  }
}

// ==========================================
// SELLER: DELETE LISTING
// ==========================================

export async function deleteSellerListingController(
  req: Request,
  res: Response,
) {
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
        message: "Only sellers can remove their listings",
      });
    }

    if (req.authUser.sellerStatus !== "APPROVED") {
      return res.status(403).json({
        success: false,
        message: "Your seller account is not approved",
      });
    }

    const result = await deleteSellerListing(
      req.authUser.id,
      String(req.params.id),
    );

    const message =
      result.mode === "ARCHIVED"
        ? "Listing removed from your active listings. Historical orders, payments and reviews have been preserved."
        : "Listing deleted successfully";

    return res.status(200).json({
      success: true,
      message,
      data: result,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to remove listing";

    const statusCode = getListingMutationStatus(message);

    if (statusCode === 500) {
      console.error("Delete seller listing error:", error);
    }

    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Failed to remove listing. Please try again."
          : message,
    });
  }
}
