import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";
import { uploadImageToImgBB } from "../../config/imgbb.js";
import { optimizeImage } from "../../utils/image-optimizer.js";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

export class ProfileImageError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ProfileImageError";
    this.statusCode = statusCode;
  }
}

export async function uploadRegistrationProfileImage(
  userId: string,
  file?: Express.Multer.File,
) {
  if (!file) {
    throw new ProfileImageError("Please select a profile image");
  }

  if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
    throw new ProfileImageError(
      "Profile image must be JPEG, PNG, WebP or AVIF",
    );
  }

  if (file.size <= 0 || file.size > MAX_IMAGE_SIZE) {
    throw new ProfileImageError(
      "Profile image must be between 1 byte and 5 MB",
    );
  }

  const db = getDB();
  const usersCollection = db.collection(COLLECTIONS.USERS);

  const userConditions: Record<string, unknown>[] = [
    { id: userId },
    { _id: userId },
  ];

  if (ObjectId.isValid(userId)) {
    userConditions.push({
      _id: new ObjectId(userId),
    });
  }

  const user = await usersCollection.findOne({
    $or: userConditions,
    isBanned: { $ne: true },
  });

  if (!user) {
    throw new ProfileImageError("User account was not found", 404);
  }

  const role = String(user.role || "USER").toUpperCase();

  // Registration image endpoint is only for buyers and sellers.
  // Pending sellers are also allowed to upload their image.
  if (role !== "USER" && role !== "SELLER") {
    throw new ProfileImageError(
      "This account cannot use registration profile image upload",
      403,
    );
  }

  const optimizedImage = await optimizeImage(file.buffer, {
    width: 600,
    height: 600,
    quality: 80,
  });

  const uploadedImage = await uploadImageToImgBB(
    optimizedImage,
    `reloop-registration-${userId}-${Date.now()}.webp`,
  );

  const profileImageUrl = uploadedImage.displayUrl || uploadedImage.url;

  if (!profileImageUrl) {
    throw new ProfileImageError("Unable to upload profile image", 502);
  }

  const now = new Date();

  // Keep ReLoop custom image field and Better Auth image
  // synchronized for navbar and dashboard avatars.
  const updateResult = await usersCollection.updateOne(
    {
      _id: user._id,
      isBanned: { $ne: true },
      role: { $in: ["USER", "SELLER", "user", "seller"] },
    },
    {
      $set: {
        profileImage: profileImageUrl,
        image: profileImageUrl,
        updatedAt: now,
      },
    },
  );

  if (updateResult.matchedCount === 0) {
    throw new ProfileImageError(
      "Account changed while uploading the image. Please try again",
      409,
    );
  }

  return {
    profileImage: profileImageUrl,
    image: profileImageUrl,
    updatedAt: now,
  };
}
