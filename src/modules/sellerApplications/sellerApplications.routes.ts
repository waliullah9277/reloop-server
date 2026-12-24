import { Router, type Request, type Response } from "express";
import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";

import { notifyAdminsSafely } from "../notifications/notifications.events.js";

import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);

// ==========================================
// HELPERS
// ==========================================

function getUserQuery(userId: string) {
  const conditions: Record<string, unknown>[] = [
    { id: userId },
    { _id: userId },
  ];

  if (ObjectId.isValid(userId)) {
    conditions.push({
      _id: new ObjectId(userId),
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

// ==========================================
// GET MY SELLER APPLICATION
// ==========================================

router.get(
  "/me",
  authorizeRoles("USER"),
  async (req: Request, res: Response) => {
    try {
      if (!req.authUser) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      const db = getDB();

      const usersCollection = db.collection(COLLECTIONS.USERS);

      const applicationsCollection = db.collection(
        COLLECTIONS.SELLER_APPLICATIONS,
      );

      const user = await usersCollection.findOne(getUserQuery(req.authUser.id));

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User account was not found",
        });
      }

      const identifiers = getUserIdentifiers(user);

      const application = await applicationsCollection.findOne({
        userId: {
          $in: identifiers,
        },
      });

      return res.status(200).json({
        success: true,
        message: "Seller application status retrieved successfully",
        data: {
          status: String(
            application?.status || user.sellerStatus || "NOT_APPLIED",
          ).toUpperCase(),

          businessName: application?.businessName || "",
          businessDescription: application?.businessDescription || "",

          createdAt: application?.createdAt || null,
          updatedAt: application?.updatedAt || null,
          reviewedAt: application?.reviewedAt || null,
        },
      });
    } catch (error) {
      console.error("Get my seller application error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to retrieve seller application",
      });
    }
  },
);

// ==========================================
// APPLY / REAPPLY TO BECOME A SELLER
// ==========================================

router.post(
  "/",
  authorizeRoles("USER"),
  async (req: Request, res: Response) => {
    try {
      if (!req.authUser) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      const businessName = String(req.body.businessName || "").trim();

      const businessDescription = String(
        req.body.businessDescription || "",
      ).trim();

      // Validation
      if (businessName.length < 2 || businessName.length > 100) {
        return res.status(400).json({
          success: false,
          message: "Business name must be between 2 and 100 characters",
        });
      }

      if (
        businessDescription.length < 20 ||
        businessDescription.length > 1000
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Business description must be between 20 and 1000 characters",
        });
      }

      const db = getDB();

      const usersCollection = db.collection(COLLECTIONS.USERS);

      const applicationsCollection = db.collection(
        COLLECTIONS.SELLER_APPLICATIONS,
      );

      const user = await usersCollection.findOne(getUserQuery(req.authUser.id));

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User account was not found",
        });
      }

      if (user.isBanned === true) {
        return res.status(403).json({
          success: false,
          message: "Your account is currently restricted",
        });
      }

      const identifiers = getUserIdentifiers(user);

      const existingApplication = await applicationsCollection.findOne({
        userId: {
          $in: identifiers,
        },
      });

      if (
        existingApplication?.status === "APPROVED" ||
        user.sellerStatus === "APPROVED"
      ) {
        return res.status(409).json({
          success: false,
          message: "Your seller application is already approved",
        });
      }

      if (existingApplication?.status === "PENDING") {
        return res.status(409).json({
          success: false,
          message: "You already have a pending seller application",
        });
      }

      const now = new Date();

      const applicationData = {
        userId: req.authUser.id,
        businessName,
        businessDescription,
        status: "PENDING",
        reviewedBy: null,
        reviewedAt: null,
        updatedAt: now,
      };

      if (existingApplication) {
        // Allow previously rejected applicants to apply again.
        await applicationsCollection.updateOne(
          {
            _id: existingApplication._id,
          },
          {
            $set: applicationData,
          },
        );
      } else {
        await applicationsCollection.insertOne({
          ...applicationData,
          createdAt: now,
        });
      }

      // Account becomes a pending seller.
      // Seller features remain protected by approved-seller middleware.
      await usersCollection.updateOne(
        {
          _id: user._id,
        },
        {
          $set: {
            role: "SELLER",
            accountType: "SELLER",
            sellerStatus: "PENDING",
            businessName,
            businessDescription,
            updatedAt: now,
          },
        },
      );

      // Notify all admins about the new application.
      await notifyAdminsSafely({
        type: "SELLER_APPLICATION_SUBMITTED",
        title: "New seller application",
        message: `${businessName} has submitted a seller application for review.`,
        href: "/dashboard/admin/seller-applications",
        entityId: req.authUser.id,
        eventKey: `seller-application-${req.authUser.id}-submitted-${now.getTime()}`,
      });

      return res.status(201).json({
        success: true,
        message: "Seller application submitted successfully",
        data: {
          status: "PENDING",
          businessName,
          businessDescription,
          createdAt: existingApplication?.createdAt || now,
          updatedAt: now,
        },
      });
    } catch (error) {
      console.error("Apply to become seller error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to submit seller application",
      });
    }
  },
);

export default router;
