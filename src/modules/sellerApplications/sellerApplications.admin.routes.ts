import { Router, type Request, type Response } from "express";
import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";
import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

const router = Router();

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

type ApplicationStatus = "PENDING" | "APPROVED" | "REJECTED";

function buildUserIdQuery(userId: string | ObjectId) {
  const userIdString = userId.toString();

  const conditions: Record<string, unknown>[] = [
    { id: userIdString },
    { _id: userIdString },
  ];

  if (ObjectId.isValid(userIdString)) {
    conditions.push({ _id: new ObjectId(userIdString) });
  }

  return { $or: conditions };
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

  return identifiers;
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

// GET all seller accounts with pagination, search and status filter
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

      // Get every seller account from users collection.
      const sellerUsers = await usersCollection
        .find({
          $or: [{ role: "SELLER" }, { accountType: "SELLER" }],
        })
        .sort({ createdAt: -1 })
        .toArray();

      // Get application documents if they exist.
      const applicationDocuments = await applicationsCollection
        .find({})
        .sort({ createdAt: -1 })
        .toArray();

      // Match application documents with their users.
      const applicationMap = new Map<string, Record<string, any>>();

      for (const application of applicationDocuments) {
        if (!application.userId) continue;

        const applicationUserId = application.userId.toString();

        if (!applicationMap.has(applicationUserId)) {
          applicationMap.set(applicationUserId, application);
        }
      }

      const formattedApplications = sellerUsers.map((user) => {
        const identifiers = getUserIdentifiers(user);

        let application: Record<string, any> | undefined;

        for (const identifier of identifiers) {
          application = applicationMap.get(identifier.toString());

          if (application) break;
        }

        const sellerStatus = normalizeStatus(
          user.sellerStatus || application?.status,
        );

        const userId = user.id || user._id?.toString() || "";

        return {
          id: application?._id?.toString() || userId,
          userId,

          businessName: application?.businessName || user.businessName || "",

          businessDescription:
            application?.businessDescription ||
            application?.description ||
            user.businessDescription ||
            "",

          nidOrDocument:
            application?.nidOrDocument || application?.documentUrl || "",

          documentUrl:
            application?.documentUrl || application?.nidOrDocument || "",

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

      // Apply status filter.
      let filteredApplications = formattedApplications;

      if (status !== "ALL") {
        filteredApplications = filteredApplications.filter(
          (application) => application.status === status,
        );
      }

      // Apply search before pagination.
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

          // totalUsers is kept for compatibility with frontend service.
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

// PATCH approve or reject a seller account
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

      // Only seller accounts can be approved or rejected here.
      if (user.role !== "SELLER" && user.accountType !== "SELLER") {
        return res.status(400).json({
          success: false,
          message: "This account is not a seller account",
        });
      }

      const now = new Date();

      const userUpdate: Record<string, unknown> = {
        sellerStatus: status,
        updatedAt: now,
      };

      if (status === "APPROVED") {
        userUpdate.role = "SELLER";
        userUpdate.accountType = "SELLER";
      } else {
        // A rejected seller should not retain seller permissions.
        userUpdate.role = "USER";
      }

      await usersCollection.updateOne(
        { _id: user._id },
        {
          $set: userUpdate,
        },
      );

      // Find application document if one exists.
      // It is optional because seller accounts can exist without one.
      const applicationUserIds = getUserIdentifiers(user);

      const application = await applicationsCollection.findOne({
        userId: {
          $in: applicationUserIds,
        },
      });

      if (application) {
        await applicationsCollection.updateOne(
          { _id: application._id },
          {
            $set: {
              status,
              reviewedAt: now,
              updatedAt: now,
            },
          },
        );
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
