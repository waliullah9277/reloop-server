import type { Request, Response } from "express";

import {
  getSellerProfile,
  updateSellerProfile,
  SellerProfileError,
} from "./seller.profile.service.js";

type SellerProfileFiles = {
  profileImage?: Express.Multer.File[];
  nidDocument?: Express.Multer.File[];
};

export async function getSellerProfileController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const profile = await getSellerProfile(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "Seller profile fetched successfully",
      data: profile,
    });
  } catch (error) {
    if (error instanceof SellerProfileError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Get seller profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch seller profile",
    });
  }
}

export async function updateSellerProfileController(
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

    const files = (req.files || {}) as SellerProfileFiles;

    const profile = await updateSellerProfile(req.authUser.id, {
      name: String(req.body.name || ""),
      phone: String(req.body.phone || ""),
      businessName: String(req.body.businessName || ""),
      businessDescription: String(req.body.businessDescription || ""),
      profileImageFile: files.profileImage?.[0],
      nidDocumentFile: files.nidDocument?.[0],
    });

    return res.status(200).json({
      success: true,
      message: "Seller profile updated successfully",
      data: profile,
    });
  } catch (error) {
    if (error instanceof SellerProfileError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Update seller profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update seller profile",
    });
  }
}
