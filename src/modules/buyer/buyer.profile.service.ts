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

export class BuyerProfileError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "BuyerProfileError";
    this.statusCode = statusCode;
  }
}

export interface UpdateBuyerProfileInput {
  name: string;
  phone: string;
  address: string;
  profileImageFile?: Express.Multer.File;
}

/* -----------------------------------------------------
   FIND BUYER
----------------------------------------------------- */

async function findBuyer(buyerId: string) {
  const db = getDB();

  const conditions: Record<string, unknown>[] = [
    { id: buyerId },
    { _id: buyerId },
  ];

  if (ObjectId.isValid(buyerId)) {
    conditions.push({
      _id: new ObjectId(buyerId),
    });
  }

  const buyer = await db.collection(COLLECTIONS.USERS).findOne({
    role: { $in: ["USER", "user"] },
    isBanned: { $ne: true },
    $or: conditions,
  });

  if (!buyer) {
    throw new BuyerProfileError("Buyer account was not found", 404);
  }

  return {
    db,
    buyer,
  };
}

/* -----------------------------------------------------
   DATE SERIALIZATION
----------------------------------------------------- */

function serializeDate(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string") {
    return value;
  }

  return null;
}

/* -----------------------------------------------------
   GET BUYER PROFILE
----------------------------------------------------- */

export async function getBuyerProfile(buyerId: string) {
  const { buyer } = await findBuyer(buyerId);

  return {
    id: String(buyer.id || buyer._id?.toString() || ""),
    name: String(buyer.name || ""),
    email: String(buyer.email || ""),
    phone: String(buyer.phone || ""),
    address: String(buyer.address || ""),

    // Support both profileImage and Better Auth image.
    profileImage: String(buyer.profileImage || buyer.image || ""),

    role: "USER",
    createdAt: serializeDate(buyer.createdAt),
    updatedAt: serializeDate(buyer.updatedAt),
  };
}

/* -----------------------------------------------------
   UPDATE BUYER PROFILE
----------------------------------------------------- */

export async function updateBuyerProfile(
  buyerId: string,
  input: UpdateBuyerProfileInput,
) {
  const name = input.name.trim();
  const phone = input.phone.trim();
  const address = input.address.trim();

  if (name.length < 2 || name.length > 80) {
    throw new BuyerProfileError(
      "Full name must be between 2 and 80 characters",
    );
  }

  if (phone.length > 20) {
    throw new BuyerProfileError("Phone number cannot exceed 20 characters");
  }

  if (address.length > 300) {
    throw new BuyerProfileError("Address cannot exceed 300 characters");
  }

  const { db, buyer } = await findBuyer(buyerId);

  let profileImageUrl = String(buyer.profileImage || buyer.image || "");

  /* -----------------------------------------------------
     PROFILE IMAGE VALIDATION AND UPLOAD
  ----------------------------------------------------- */

  if (input.profileImageFile) {
    const file = input.profileImageFile;

    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new BuyerProfileError(
        "Profile image must be JPEG, PNG, WebP or AVIF",
      );
    }

    if (file.size > MAX_IMAGE_SIZE) {
      throw new BuyerProfileError("Profile image cannot exceed 5 MB");
    }

    const optimizedImage = await optimizeImage(file.buffer, {
      width: 600,
      height: 600,
      quality: 80,
    });

    const uploadedImage = await uploadImageToImgBB(
      optimizedImage,
      `reloop-buyer-profile-${buyerId}-${Date.now()}.webp`,
    );

    profileImageUrl = uploadedImage.displayUrl || uploadedImage.url;
  }

  /* -----------------------------------------------------
     SAVE PROFILE

     Keep both fields synchronized:
     profileImage = ReLoop custom field
     image        = Better Auth standard field
  ----------------------------------------------------- */

  const now = new Date();

  await db.collection(COLLECTIONS.USERS).updateOne(
    { _id: buyer._id },
    {
      $set: {
        name,
        phone,
        address,
        profileImage: profileImageUrl,
        image: profileImageUrl,
        updatedAt: now,
      },
    },
  );

  return getBuyerProfile(buyerId);
}
