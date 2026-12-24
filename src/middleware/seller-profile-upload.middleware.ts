import multer from "multer";

const storage = multer.memoryStorage();

const profileImageTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const nidDocumentTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "application/pdf",
]);

const fileFilter: multer.Options["fileFilter"] = (_req, file, callback) => {
  if (
    file.fieldname === "profileImage" &&
    profileImageTypes.has(file.mimetype)
  ) {
    return callback(null, true);
  }

  if (file.fieldname === "nidDocument" && nidDocumentTypes.has(file.mimetype)) {
    return callback(null, true);
  }

  callback(
    new Error(
      file.fieldname === "nidDocument"
        ? "NID must be a JPG, PNG, WebP, AVIF or PDF file"
        : "Profile image must be a JPEG, PNG, WebP or AVIF file",
    ),
  );
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 2,
  },
});

export const uploadSellerProfileFiles = upload.fields([
  { name: "profileImage", maxCount: 1 },
  { name: "nidDocument", maxCount: 1 },
]);
