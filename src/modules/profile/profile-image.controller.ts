import type { Request, Response } from "express";

import {
  uploadRegistrationProfileImage,
  ProfileImageError,
} from "./profile-image.service.js";

export async function uploadRegistrationProfileImageController(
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

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a profile image",
      });
    }

    const result = await uploadRegistrationProfileImage(
      req.authUser.id,
      req.file,
    );

    return res.status(200).json({
      success: true,
      message: "Profile image uploaded successfully",
      data: result,
    });
  } catch (error) {
    if (error instanceof ProfileImageError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Registration profile image upload error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to upload profile image",
    });
  }
}
