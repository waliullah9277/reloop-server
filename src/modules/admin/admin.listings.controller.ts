import type { Request, Response } from "express";

import { notifyUserSafely } from "../notifications/notifications.events.js";

import {
  getAdminListings,
  getAdminListingById,
  updateAdminListingStatus,
  removeAdminListing,
} from "./admin.listings.service.js";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

function getErrorStatus(error: unknown) {
  const message = getErrorMessage(error);

  if (message === "Listing not found") return 404;

  if (
    message === "Listing has already been removed" ||
    message.includes("active checkout reservation") ||
    message.includes("could not be removed")
  ) {
    return 409;
  }

  if (
    message === "Invalid listing ID" ||
    message === "Invalid listing status filter" ||
    message === "Status must be APPROVED or REJECTED" ||
    message === "Rejection reason is required" ||
    message === "Only pending listings can be reviewed" ||
    message === "Listing has already been reviewed" ||
    message === "Removed listings cannot be reviewed" ||
    message.startsWith("Removal reason must be")
  ) {
    return 400;
  }

  return 500;
}

// ==========================================
// GET ALL LISTINGS
// ==========================================

export async function getAdminListingsController(req: Request, res: Response) {
  try {
    const result = await getAdminListings({
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      status: req.query.status,
    });

    return res.status(200).json({
      success: true,
      message: "Listings retrieved successfully",
      data: result.listings,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Get admin listings error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

// ==========================================
// GET SINGLE LISTING
// ==========================================

export async function getAdminListingByIdController(
  req: Request,
  res: Response,
) {
  try {
    const listingId = req.params.id;

    if (typeof listingId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid listing ID",
      });
    }

    const listing = await getAdminListingById(listingId);

    return res.status(200).json({
      success: true,
      message: "Listing details retrieved successfully",
      data: listing,
    });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

// ==========================================
// APPROVE OR REJECT LISTING
// ==========================================

export async function updateAdminListingStatusController(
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

    const listingId = req.params.id;

    if (typeof listingId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid listing ID",
      });
    }

    const status = req.body.status;

    const rejectionReason =
      typeof req.body.rejectionReason === "string"
        ? req.body.rejectionReason
        : "";

    if (status !== "APPROVED" && status !== "REJECTED") {
      return res.status(400).json({
        success: false,
        message: "Status must be APPROVED or REJECTED",
      });
    }

    const listing = await updateAdminListingStatus(
      listingId,
      req.authUser.id,
      status,
      rejectionReason,
    );

    const sellerId = String(listing.seller?.id || "");

    await notifyUserSafely({
      userId: sellerId,
      type: status === "APPROVED" ? "LISTING_APPROVED" : "LISTING_REJECTED",

      title:
        status === "APPROVED"
          ? "Your listing has been approved"
          : "Your listing was not approved",

      message:
        status === "APPROVED"
          ? `${listing.title} is approved and can appear in the marketplace.`
          : `${listing.title} was rejected. ${listing.rejectionReason || "Please review the listing and update it."}`,

      href: "/dashboard/seller/listings",
      entityId: listingId,

      eventKey: `listing-${listingId}-reviewed-${status.toLowerCase()}`,
    });

    return res.status(200).json({
      success: true,
      message:
        status === "APPROVED"
          ? "Listing approved successfully"
          : "Listing rejected successfully",
      data: listing,
    });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

// ==========================================
// REMOVE LISTING BY ADMIN
// ==========================================

export async function removeAdminListingController(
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

    const listingId = req.params.id;

    if (typeof listingId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid listing ID",
      });
    }

    const reason = typeof req.body.reason === "string" ? req.body.reason : "";

    const listing = await removeAdminListing(
      listingId,
      req.authUser.id,
      reason,
    );

    await notifyUserSafely({
      userId: String(listing.seller?.id || ""),
      type: "LISTING_REMOVED",
      title: "Your listing was removed",
      message: `${listing.title} was removed from the marketplace. Reason: ${listing.removalReason || reason}`,
      href: "/dashboard/seller/listings",
      entityId: listingId,
      eventKey: `listing-${listingId}-removed`,
    });

    return res.status(200).json({
      success: true,
      message: "Listing removed from marketplace successfully",
      data: listing,
    });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}
