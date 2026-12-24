import type { Request, Response } from "express";

import {
  getBuyerProfile,
  updateBuyerProfile,
  BuyerProfileError,
} from "./buyer.profile.service.js";

/* -------------------------------------------------------
   GET BUYER PROFILE
------------------------------------------------------- */

export async function getBuyerProfileController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const profile = await getBuyerProfile(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "Buyer profile fetched successfully",
      data: profile,
    });
  } catch (error) {
    if (error instanceof BuyerProfileError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Get buyer profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch buyer profile",
    });
  }
}

/* -------------------------------------------------------
   UPDATE BUYER PROFILE
------------------------------------------------------- */

export async function updateBuyerProfileController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const profile = await updateBuyerProfile(req.authUser.id, {
      name: String(req.body.name || ""),
      phone: String(req.body.phone || ""),
      address: String(req.body.address || ""),
      profileImageFile: req.file,
    });

    return res.status(200).json({
      success: true,
      message: "Buyer profile updated successfully",
      data: profile,
    });
  } catch (error) {
    if (error instanceof BuyerProfileError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Update buyer profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update buyer profile",
    });
  }
}
