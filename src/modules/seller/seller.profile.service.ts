import { ObjectId, type Document, type Filter } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";
import { uploadImageToImgBB } from "../../config/imgbb.js";
import { optimizeImage } from "../../utils/image-optimizer.js";

const MAX_NID_SIZE = 5 * 1024 * 1024;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const ALLOWED_NID_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "application/pdf",
]);

export class SellerProfileError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "SellerProfileError";
    this.statusCode = statusCode;
  }
}

export interface UpdateSellerProfileInput {
  name: string;
  phone: string;
  businessName: string;
  businessDescription: string;
  profileImageFile?: Express.Multer.File;
  nidDocumentFile?: Express.Multer.File;
}

/* -------------------------------------------------------
   SELLER QUERY
------------------------------------------------------- */

function getSellerQuery(sellerId: string): Filter<Document> {
  const conditions: any[] = [{ id: sellerId }, { _id: sellerId }];

  if (ObjectId.isValid(sellerId)) {
    conditions.push({
      _id: new ObjectId(sellerId),
    });
  }

  return {
    role: "SELLER",
    isBanned: { $ne: true },
    $or: conditions,
  } as Filter<Document>;
}

/* -------------------------------------------------------
   APPLICATION USER IDENTIFIERS
------------------------------------------------------- */

function getApplicationUserIds(user: Document, sellerId: string) {
  const identifiers: (string | ObjectId)[] = [sellerId];

  if (typeof user.id === "string") {
    identifiers.push(user.id);
  }

  if (user._id instanceof ObjectId) {
    identifiers.push(user._id, user._id.toString());
  }

  return [
    ...new Map(identifiers.map((value) => [value.toString(), value])).values(),
  ];
}

/* -------------------------------------------------------
   DATE SERIALIZATION
------------------------------------------------------- */

function serializeDate(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string") {
    return value;
  }

  return null;
}

/* -------------------------------------------------------
   GET SELLER AND APPLICATION
------------------------------------------------------- */

async function getSellerAndApplication(sellerId: string) {
  const db = getDB();

  const usersCollection = db.collection(COLLECTIONS.USERS);

  const applicationsCollection = db.collection(COLLECTIONS.SELLER_APPLICATIONS);

  const user = await usersCollection.findOne(getSellerQuery(sellerId));

  if (!user) {
    throw new SellerProfileError("Seller account was not found", 404);
  }

  const identifiers = getApplicationUserIds(user, sellerId);

  const application = await applicationsCollection.findOne({
    userId: { $in: identifiers },
  });

  return {
    db,
    user,
    application,
    identifiers,
  };
}

/* -------------------------------------------------------
   GET SELLER PROFILE
------------------------------------------------------- */

export async function getSellerProfile(sellerId: string) {
  const { user, application } = await getSellerAndApplication(sellerId);

  const nidDocument = application?.nidDocument;

  return {
    id: String(user.id || user._id?.toString() || ""),
    name: String(user.name || ""),
    email: String(user.email || ""),
    phone: String(user.phone || ""),

    businessName: String(application?.businessName || user.businessName || ""),

    businessDescription: String(
      application?.businessDescription || user.businessDescription || "",
    ),

    // Support both profileImage and Better Auth image.
    profileImage: String(user.profileImage || user.image || ""),

    role: "SELLER",

    sellerStatus: String(user.sellerStatus || "PENDING"),

    hasNidDocument: Boolean(nidDocument?.data),

    nidDocumentFileName: String(nidDocument?.fileName || ""),

    nidDocumentUploadedAt: serializeDate(nidDocument?.uploadedAt),

    createdAt: serializeDate(user.createdAt),
    updatedAt: serializeDate(user.updatedAt),
  };
}

/* -------------------------------------------------------
   UPDATE SELLER PROFILE AND VERIFICATION DOCUMENT
------------------------------------------------------- */

export async function updateSellerProfile(
  sellerId: string,
  input: UpdateSellerProfileInput,
) {
  const name = input.name.trim();
  const phone = input.phone.trim();
  const businessName = input.businessName.trim();
  const businessDescription = input.businessDescription.trim();

  if (name.length < 2 || name.length > 80) {
    throw new SellerProfileError(
      "Full name must be between 2 and 80 characters",
    );
  }

  if (phone.length > 20) {
    throw new SellerProfileError("Phone number cannot exceed 20 characters");
  }

  if (businessName.length < 2 || businessName.length > 100) {
    throw new SellerProfileError(
      "Business name must be between 2 and 100 characters",
    );
  }

  if (businessDescription.length < 20 || businessDescription.length > 1000) {
    throw new SellerProfileError(
      "Business description must be between 20 and 1000 characters",
    );
  }

  const { db, user, application } = await getSellerAndApplication(sellerId);

  const usersCollection = db.collection(COLLECTIONS.USERS);

  const applicationsCollection = db.collection(COLLECTIONS.SELLER_APPLICATIONS);

  const existingNid = Boolean(application?.nidDocument?.data);

  if (!input.nidDocumentFile && !existingNid) {
    throw new SellerProfileError("Please upload your NID document");
  }

  let profileImageUrl = String(user.profileImage || user.image || "");

  /* -------------------------------------------------------
     PROFILE IMAGE VALIDATION AND UPLOAD
  ------------------------------------------------------- */

  if (input.profileImageFile) {
    const file = input.profileImageFile;

    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new SellerProfileError(
        "Profile image must be JPEG, PNG, WebP or AVIF",
      );
    }

    if (file.size > MAX_IMAGE_SIZE) {
      throw new SellerProfileError("Profile image cannot exceed 5 MB");
    }

    const optimizedImage = await optimizeImage(file.buffer, {
      width: 600,
      height: 600,
      quality: 80,
    });

    const uploadedImage = await uploadImageToImgBB(
      optimizedImage,
      `reloop-seller-profile-${sellerId}-${Date.now()}.webp`,
    );

    profileImageUrl = uploadedImage.displayUrl || uploadedImage.url;
  }

  /* -------------------------------------------------------
     PRIVATE NID DOCUMENT
  ------------------------------------------------------- */

  let nidDocumentData: Record<string, unknown> | null = null;

  if (input.nidDocumentFile) {
    const file = input.nidDocumentFile;

    if (!ALLOWED_NID_TYPES.has(file.mimetype)) {
      throw new SellerProfileError(
        "NID must be a JPG, PNG, WebP, AVIF or PDF file",
      );
    }

    if (file.size > MAX_NID_SIZE) {
      throw new SellerProfileError("NID document cannot exceed 5 MB");
    }

    nidDocumentData = {
      data: file.buffer,
      contentType: file.mimetype,
      fileName: file.originalname.replace(/[^\w.-]/g, "_"),
      uploadedAt: new Date(),
    };
  }

  /* -------------------------------------------------------
     SAVE PROFILE AND APPLICATION
  ------------------------------------------------------- */

  const now = new Date();

  const currentStatus = String(user.sellerStatus || "PENDING").toUpperCase();

  const applicationUpdate: Record<string, unknown> = {
    userId: sellerId,
    businessName,
    businessDescription,
    status: currentStatus,
    updatedAt: now,
  };

  if (!application) {
    applicationUpdate.createdAt = now;
    applicationUpdate.reviewedBy = null;
    applicationUpdate.reviewedAt = null;
  }

  if (nidDocumentData) {
    applicationUpdate.nidDocument = nidDocumentData;
  }

  // Keep Better Auth image and ReLoop profileImage synchronized.
  await usersCollection.updateOne(
    { _id: user._id },
    {
      $set: {
        name,
        phone,
        businessName,
        businessDescription,
        profileImage: profileImageUrl,
        image: profileImageUrl,
        updatedAt: now,
      },
    },
  );

  if (application) {
    await applicationsCollection.updateOne({ _id: application._id }, {
      $set: applicationUpdate,
    } as any);
  } else {
    await applicationsCollection.insertOne(applicationUpdate as Document);
  }

  return getSellerProfile(sellerId);
}
