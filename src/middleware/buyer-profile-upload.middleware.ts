import multer from "multer";
import type { Request, Response, NextFunction } from "express";

const storage = multer.memoryStorage();

const allowedTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const upload = multer({
  storage,
  fileFilter: (_req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) {
      return callback(
        new Error("Profile image must be JPEG, PNG, WebP or AVIF"),
      );
    }

    callback(null, true);
  },
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
});

const uploadSingle = upload.single("profileImage");

export function uploadBuyerProfileImage(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  uploadSingle(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      const message =
        error.code === "LIMIT_FILE_SIZE"
          ? "Profile image cannot exceed 5 MB"
          : "Unable to process profile image";

      return res.status(400).json({
        success: false,
        message,
      });
    }

    if (error) {
      return res.status(400).json({
        success: false,
        message:
          error instanceof Error ? error.message : "Invalid profile image",
      });
    }

    return next();
  });
}
