import type { Request, Response } from "express";

import {
  getAdminProfile,
  updateAdminProfile,
  AdminProfileError,
} from "./admin.profile.service.js";

export async function getAdminProfileController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const profile = await getAdminProfile(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "Admin profile fetched successfully",
      data: profile,
    });
  } catch (error) {
    if (error instanceof AdminProfileError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Get admin profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch admin profile",
    });
  }
}

export async function updateAdminProfileController(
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

    const profile = await updateAdminProfile(req.authUser.id, {
      name: String(req.body.name || ""),
      phone: String(req.body.phone || ""),
      address: String(req.body.address || ""),
      profileImageFile: req.file,
    });

    return res.status(200).json({
      success: true,
      message: "Admin profile updated successfully",
      data: profile,
    });
  } catch (error) {
    if (error instanceof AdminProfileError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Update admin profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update admin profile",
    });
  }
}
