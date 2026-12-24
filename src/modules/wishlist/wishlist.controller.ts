import type { Request, Response } from "express";

import {
  addToWishlist,
  getMyWishlist,
  removeFromWishlist,
  WishlistServiceError,
} from "./wishlist.service.js";

function handleWishlistError(error: unknown, res: Response, fallback: string) {
  if (error instanceof WishlistServiceError) {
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

function getListingId(req: Request) {
  return Array.isArray(req.params.listingId)
    ? req.params.listingId[0]
    : req.params.listingId;
}

/* GET MY WISHLIST */

export async function getMyWishlistController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to view your wishlist",
      });
    }

    const result = await getMyWishlist(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "Wishlist fetched successfully",
      data: result,
    });
  } catch (error) {
    return handleWishlistError(error, res, "Failed to fetch your wishlist");
  }
}

/* ADD TO WISHLIST */

export async function addToWishlistController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to save products",
      });
    }

    const result = await addToWishlist(req.authUser.id, getListingId(req));

    return res.status(200).json({
      success: true,
      message: "Product added to your wishlist",
      data: result,
    });
  } catch (error) {
    return handleWishlistError(error, res, "Failed to add product to wishlist");
  }
}

/* REMOVE FROM WISHLIST */

export async function removeFromWishlistController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to manage your wishlist",
      });
    }

    const result = await removeFromWishlist(req.authUser.id, getListingId(req));

    return res.status(200).json({
      success: true,
      message: "Product removed from your wishlist",
      data: result,
    });
  } catch (error) {
    return handleWishlistError(
      error,
      res,
      "Failed to remove product from wishlist",
    );
  }
}
