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

export class AdminProfileError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "AdminProfileError";
    this.statusCode = statusCode;
  }
}

export interface UpdateAdminProfileInput {
  name: string;
  phone: string;
  address: string;
  profileImageFile?: Express.Multer.File;
}

async function findAdmin(adminId: string) {
  const db = getDB();

  const conditions: Record<string, unknown>[] = [
    { id: adminId },
    { _id: adminId },
  ];

  if (ObjectId.isValid(adminId)) {
    conditions.push({
      _id: new ObjectId(adminId),
    });
  }

  const admin = await db.collection(COLLECTIONS.USERS).findOne({
    role: { $in: ["ADMIN", "admin"] },
    isBanned: { $ne: true },
    $or: conditions,
  });

  if (!admin) {
    throw new AdminProfileError("Admin account was not found", 404);
  }

  return { db, admin };
}

function serializeDate(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string") {
    return value;
  }

  return null;
}

export async function getAdminProfile(adminId: string) {
  const { admin } = await findAdmin(adminId);

  return {
    id: String(admin.id || admin._id?.toString() || ""),
    name: String(admin.name || ""),
    email: String(admin.email || ""),
    phone: String(admin.phone || ""),
    address: String(admin.address || ""),
    profileImage: String(admin.profileImage || admin.image || ""),
    role: "ADMIN",
    createdAt: serializeDate(admin.createdAt),
    updatedAt: serializeDate(admin.updatedAt),
  };
}

export async function updateAdminProfile(
  adminId: string,
  input: UpdateAdminProfileInput,
) {
  const name = input.name.trim();
  const phone = input.phone.trim();
  const address = input.address.trim();

  if (name.length < 2 || name.length > 80) {
    throw new AdminProfileError(
      "Full name must be between 2 and 80 characters",
    );
  }

  if (phone.length > 20) {
    throw new AdminProfileError("Phone number cannot exceed 20 characters");
  }

  if (address.length > 300) {
    throw new AdminProfileError("Address cannot exceed 300 characters");
  }

  const { db, admin } = await findAdmin(adminId);

  let profileImageUrl = String(admin.profileImage || admin.image || "");

  if (input.profileImageFile) {
    const file = input.profileImageFile;

    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new AdminProfileError(
        "Profile image must be JPEG, PNG, WebP or AVIF",
      );
    }

    if (file.size > MAX_IMAGE_SIZE) {
      throw new AdminProfileError("Profile image cannot exceed 5 MB");
    }

    const optimizedImage = await optimizeImage(file.buffer, {
      width: 600,
      height: 600,
      quality: 80,
    });

    const uploadedImage = await uploadImageToImgBB(
      optimizedImage,
      `reloop-admin-profile-${adminId}-${Date.now()}.webp`,
    );

    profileImageUrl = uploadedImage.displayUrl || uploadedImage.url;
  }

  const now = new Date();

  await db.collection(COLLECTIONS.USERS).updateOne(
    { _id: admin._id },
    {
      $set: {
        name,
        phone,
        address,
        profileImage: profileImageUrl,

        // Better Auth standard image field.
        // Navbar can read this from the authenticated session.
        image: profileImageUrl,

        updatedAt: now,
      },
    },
  );

  return getAdminProfile(adminId);
}
