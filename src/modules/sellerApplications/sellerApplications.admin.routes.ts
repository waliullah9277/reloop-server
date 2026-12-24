import { Router, type Request, type Response } from "express";
import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

import { notifyUserSafely } from "../notifications/notifications.events.js";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

const router = Router();

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

type ApplicationStatus = "PENDING" | "APPROVED" | "REJECTED";

// ==========================================
// HELPERS
// ==========================================

function buildUserIdQuery(userId: string | ObjectId) {
  const userIdString = userId.toString();

  const conditions: Record<string, unknown>[] = [
    { id: userIdString },
    { _id: userIdString },
  ];

  if (ObjectId.isValid(userIdString)) {
    conditions.push({
      _id: new ObjectId(userIdString),
    });
  }

  return {
    $or: conditions,
  };
}

function getUserIdentifiers(user: Record<string, any>) {
  const identifiers: (string | ObjectId)[] = [];

  if (user.id) {
    identifiers.push(String(user.id));
  }

  if (user._id) {
    identifiers.push(user._id);
    identifiers.push(user._id.toString());
  }

  return [
    ...new Map(identifiers.map((value) => [value.toString(), value])).values(),
  ];
}

function normalizeStatus(value: unknown): ApplicationStatus {
  const status = String(value || "PENDING").toUpperCase();

  if (status === "APPROVED" || status === "REJECTED") {
    return status;
  }

  return "PENDING";
}

function formatDateValue(value: unknown) {
  return value instanceof Date || typeof value === "string" ? value : null;
}

// ==========================================
// GET ALL SELLER ACCOUNTS
// ==========================================

router.get(
  "/",
  requireAuth,
  authorizeRoles("ADMIN"),
  async (req: Request, res: Response) => {
    try {
      const db = getDB();

      const usersCollection = db.collection(COLLECTIONS.USERS);

      const applicationsCollection = db.collection(
        COLLECTIONS.SELLER_APPLICATIONS,
      );

      const requestedPage = Number.parseInt(String(req.query.page || "1"), 10);

      const requestedLimit = Number.parseInt(
        String(req.query.limit || DEFAULT_LIMIT),
        10,
      );

      const page =
        Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;

      const limit =
        Number.isFinite(requestedLimit) && requestedLimit > 0
          ? Math.min(requestedLimit, MAX_LIMIT)
          : DEFAULT_LIMIT;

      const search =
        typeof req.query.search === "string"
          ? req.query.search.trim().toLowerCase()
          : "";

      const status =
        typeof req.query.status === "string"
          ? req.query.status.toUpperCase()
          : "ALL";

      const allowedStatuses = ["ALL", "PENDING", "APPROVED", "REJECTED"];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid application status filter",
        });
      }

      // Get existing seller accounts.
      const sellerUsers = await usersCollection
        .find({
          $or: [{ role: "SELLER" }, { accountType: "SELLER" }],
        })
        .sort({
          createdAt: -1,
        })
        .toArray();

      // Get seller application documents.
      const applicationDocuments = await applicationsCollection
        .find({})
        .sort({
          createdAt: -1,
        })
        .toArray();

      // Match applications with seller accounts.
      const applicationMap = new Map<string, Record<string, any>>();

      for (const application of applicationDocuments) {
        if (!application.userId) continue;

        const applicationUserId = application.userId.toString();

        if (!applicationMap.has(applicationUserId)) {
          applicationMap.set(applicationUserId, application);
        }
      }

      const formattedApplications = sellerUsers.map((user) => {
        const identifiers = getUserIdentifiers(user as Record<string, any>);

        let application: Record<string, any> | undefined;

        for (const identifier of identifiers) {
          application = applicationMap.get(identifier.toString());

          if (application) break;
        }

        const sellerStatus = normalizeStatus(
          user.sellerStatus || application?.status,
        );

        const userId = user.id || user._id?.toString() || "";

        const hasPrivateNid = Boolean(application?.nidDocument?.data);

        const legacyDocumentUrl =
          application?.documentUrl || application?.nidOrDocument || "";

        // Private NID uses the authenticated Admin endpoint.
        const documentUrl = hasPrivateNid
          ? `/api/admin/seller-applications/${encodeURIComponent(
              userId,
            )}/document`
          : legacyDocumentUrl;

        return {
          id: application?._id?.toString() || userId,
          userId,

          businessName: application?.businessName || user.businessName || "",

          businessDescription:
            application?.businessDescription ||
            application?.description ||
            user.businessDescription ||
            "",

          nidOrDocument: documentUrl,
          documentUrl,
          hasNidDocument: hasPrivateNid,

          status: sellerStatus,

          reviewedBy: application?.reviewedBy || null,

          reviewedAt: formatDateValue(application?.reviewedAt),

          createdAt: formatDateValue(application?.createdAt || user.createdAt),

          updatedAt: formatDateValue(application?.updatedAt || user.updatedAt),

          applicant: {
            id: userId,
            name: user.name || "Unknown Applicant",
            email: user.email || "",
            profileImage: user.profileImage || "",
            phone: user.phone || "",
            role: user.role || "USER",
            isBanned: user.isBanned === true,
          },
        };
      });

      let filteredApplications = formattedApplications;

      // Filter by status.
      if (status !== "ALL") {
        filteredApplications = filteredApplications.filter(
          (application) => application.status === status,
        );
      }

      // Search by applicant and business information.
      if (search) {
        filteredApplications = filteredApplications.filter((application) => {
          const searchableText = [
            application.applicant.name,
            application.applicant.email,
            application.businessName,
            application.businessDescription,
            application.applicant.phone,
          ]
            .join(" ")
            .toLowerCase();

          return searchableText.includes(search);
        });
      }

      // Pagination.
      const totalApplications = filteredApplications.length;

      const totalPages = Math.ceil(totalApplications / limit);

      const skip = (page - 1) * limit;

      const paginatedApplications = filteredApplications.slice(
        skip,
        skip + limit,
      );

      return res.status(200).json({
        success: true,
        message: "Seller applications retrieved successfully",

        data: paginatedApplications,

        pagination: {
          currentPage: page,
          limit,
          totalUsers: totalApplications,
          totalApplications,
          totalPages,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1,
        },
      });
    } catch (error) {
      console.error("Get seller applications error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to retrieve seller applications",
      });
    }
  },
);

// ==========================================
// VIEW PRIVATE NID DOCUMENT
// Admin authentication is required.
// ==========================================

router.get(
  "/:userId/document",
  requireAuth,
  authorizeRoles("ADMIN"),
  async (req: Request, res: Response) => {
    try {
      const userIdParam = req.params.userId;

      const userId = Array.isArray(userIdParam) ? userIdParam[0] : userIdParam;

      if (!userId) {
        return res.status(400).json({
          success: false,
          message: "User ID is required",
        });
      }

      const db = getDB();

      const usersCollection = db.collection(COLLECTIONS.USERS);

      const applicationsCollection = db.collection(
        COLLECTIONS.SELLER_APPLICATIONS,
      );

      const user = await usersCollection.findOne(buildUserIdQuery(userId));

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "Seller account not found",
        });
      }

      const identifiers = getUserIdentifiers(user as Record<string, any>);

      const application = await applicationsCollection.findOne({
        userId: {
          $in: identifiers,
        },
      });

      const nidDocument = application?.nidDocument;

      if (!nidDocument?.data) {
        return res.status(404).json({
          success: false,
          message: "NID document was not found",
        });
      }

      const allowedTypes = new Set([
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "application/pdf",
      ]);

      const contentType = String(nidDocument.contentType || "");

      if (!allowedTypes.has(contentType)) {
        return res.status(415).json({
          success: false,
          message: "Unsupported NID document format",
        });
      }

      const storedData = nidDocument.data;

      const fileBuffer = Buffer.isBuffer(storedData)
        ? storedData
        : Buffer.from(storedData.buffer || storedData);

      const safeFileName = String(
        nidDocument.fileName || "seller-nid-document",
      ).replace(/[^\w.-]/g, "_");

      res.setHeader("Content-Type", contentType);

      res.setHeader(
        "Content-Disposition",
        `inline; filename="${safeFileName}"`,
      );

      res.setHeader("Content-Length", fileBuffer.length);
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");

      return res.status(200).send(fileBuffer);
    } catch (error) {
      console.error("View seller NID document error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to retrieve NID document",
      });
    }
  },
);

// ==========================================
// APPROVE OR REJECT SELLER
// ==========================================

router.patch(
  "/:userId/status",
  requireAuth,
  authorizeRoles("ADMIN"),
  async (req: Request, res: Response) => {
    try {
      const userIdParam = req.params.userId;

      const userId = Array.isArray(userIdParam) ? userIdParam[0] : userIdParam;

      const status = String(req.body.status || "").toUpperCase();

      if (!userId) {
        return res.status(400).json({
          success: false,
          message: "User ID is required",
        });
      }

      if (!["APPROVED", "REJECTED"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Status must be APPROVED or REJECTED",
        });
      }

      const db = getDB();

      const usersCollection = db.collection(COLLECTIONS.USERS);

      const applicationsCollection = db.collection(
        COLLECTIONS.SELLER_APPLICATIONS,
      );

      const user = await usersCollection.findOne(buildUserIdQuery(userId));

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "Seller account not found",
        });
      }

      if (user.role !== "SELLER" && user.accountType !== "SELLER") {
        return res.status(400).json({
          success: false,
          message: "This account is not a seller account",
        });
      }

      // Find the seller's application before changing account status.
      const applicationUserIds = getUserIdentifiers(
        user as Record<string, any>,
      );

      const application = await applicationsCollection.findOne({
        userId: {
          $in: applicationUserIds,
        },
      });

      // NID is mandatory before seller approval.
      if (status === "APPROVED" && !application?.nidDocument?.data) {
        return res.status(400).json({
          success: false,
          message: "Seller must submit an NID document before approval.",
        });
      }

      const now = new Date();

      const previousStatus = String(
        user.sellerStatus || application?.status || "",
      ).toUpperCase();

      const userUpdate: Record<string, unknown> = {
        sellerStatus: status,
        updatedAt: now,
      };

      if (status === "APPROVED") {
        userUpdate.role = "SELLER";
        userUpdate.accountType = "SELLER";
      } else {
        userUpdate.role = "USER";
      }

      await usersCollection.updateOne(
        {
          _id: user._id,
        },
        {
          $set: userUpdate,
        },
      );

      if (application) {
        await applicationsCollection.updateOne(
          {
            _id: application._id,
          },
          {
            $set: {
              status,
              reviewedAt: now,
              updatedAt: now,
            },
          },
        );
      }

      // Notify the applicant only when their status changes.
      if (previousStatus !== status) {
        await notifyUserSafely({
          userId,

          type:
            status === "APPROVED"
              ? "SELLER_APPLICATION_APPROVED"
              : "SELLER_APPLICATION_REJECTED",

          title:
            status === "APPROVED"
              ? "Your seller application was approved"
              : "Your seller application was rejected",

          message:
            status === "APPROVED"
              ? "Your seller account is approved. You can now access your Seller Dashboard and manage listings."
              : "Your seller application was not approved. You can review your information and apply again from your Buyer Dashboard.",

          href:
            status === "APPROVED"
              ? "/dashboard/seller"
              : "/dashboard/buyer/become-seller",

          entityId: application?._id?.toString() || userId,

          eventKey: `seller-application-${userId}-${status.toLowerCase()}-${now.getTime()}`,
        });
      }

      return res.status(200).json({
        success: true,

        message:
          status === "APPROVED"
            ? "Seller account approved successfully"
            : "Seller account rejected successfully",

        data: {
          userId,
          status,
        },
      });
    } catch (error) {
      console.error("Update seller application status error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to update seller application status",
      });
    }
  },
);

export default router;
