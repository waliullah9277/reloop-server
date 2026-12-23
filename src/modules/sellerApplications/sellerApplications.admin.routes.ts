import { Router, type Request, type Response } from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";
import {
  requireAuth,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";

const router = Router();

// const allowedStatuses = ["PENDING", "APPROVED", "REJECTED"];

// GET all seller applications
router.get(
  "/",
  requireAuth,
  authorizeRoles("ADMIN"),
  async (_req: Request, res: Response) => {
    try {
      const db = getDB();

      const applications = await db
        .collection(COLLECTIONS.SELLER_APPLICATIONS)
        .find({})
        .sort({ createdAt: -1 })
        .toArray();

      return res.status(200).json({
        success: true,
        message: "Seller applications retrieved successfully",
        data: applications,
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

// PATCH seller application status
router.patch(
  "/:userId/status",
  requireAuth,
  authorizeRoles("ADMIN"),
  async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const { status } = req.body;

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

      const applications = db.collection(COLLECTIONS.SELLER_APPLICATIONS);

      const users = db.collection(COLLECTIONS.USERS);

      const application = await applications.findOne({ userId });

      if (!application) {
        return res.status(404).json({
          success: false,
          message: "Seller application not found",
        });
      }

      const userIdConditions: Record<string, unknown>[] = [
        { id: userId },
        { _id: userId },
      ];

      if (ObjectId.isValid(userId)) {
        userIdConditions.push({ _id: new ObjectId(userId) });
      }

      const user = await users.findOne({
        $or: userIdConditions,
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "Seller user account not found",
        });
      }

      const now = new Date();

      await users.updateOne(
        { _id: user._id },
        {
          $set: {
            sellerStatus: status,
            updatedAt: now,
          },
        },
      );

      await applications.updateOne(
        { userId },
        {
          $set: {
            status,
            updatedAt: now,
            reviewedAt: now,
          },
        },
      );

      return res.status(200).json({
        success: true,
        message: `Seller application ${status.toLowerCase()} successfully`,
        data: {
          userId,
          status,
        },
      });
    } catch (error) {
      console.error("Update seller application error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to update seller application",
      });
    }
  },
);

export default router;
