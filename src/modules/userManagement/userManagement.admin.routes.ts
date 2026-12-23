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

function buildUserIdQuery(userId: string) {
  const conditions: Record<string, unknown>[] = [
    { id: userId },
    { _id: userId },
  ];

  if (ObjectId.isValid(userId)) {
    conditions.push({ _id: new ObjectId(userId) });
  }

  return { $or: conditions };
}

// GET all users with server-side pagination
router.get(
  "/",
  requireAuth,
  authorizeRoles("ADMIN"),
  async (req: Request, res: Response) => {
    try {
      const db = getDB();
      const usersCollection = db.collection(COLLECTIONS.USERS);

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
        typeof req.query.search === "string" ? req.query.search.trim() : "";

      const role =
        typeof req.query.role === "string"
          ? req.query.role.toUpperCase()
          : "ALL";

      const allowedRoles = ["ALL", "USER", "SELLER", "ADMIN"];

      if (!allowedRoles.includes(role)) {
        return res.status(400).json({
          success: false,
          message: "Invalid user role filter",
        });
      }

      const query: Record<string, unknown> = {};

      if (role !== "ALL") {
        query.role = role;
      }

      if (search) {
        query.$or = [
          { name: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
        ];
      }

      const totalUsers = await usersCollection.countDocuments(query);

      const totalPages = Math.ceil(totalUsers / limit);
      const skip = (page - 1) * limit;

      const users = await usersCollection
        .find(query, {
          projection: {
            _id: 1,
            id: 1,
            name: 1,
            email: 1,
            role: 1,
            accountType: 1,
            sellerStatus: 1,
            isBanned: 1,
            createdAt: 1,
            updatedAt: 1,
          },
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray();

      const formattedUsers = users.map((user) => ({
        id: user.id || user._id?.toString(),
        name: user.name || "Unknown User",
        email: user.email || "",
        role: user.role || "USER",
        accountType: user.accountType || "BUYER",
        sellerStatus: user.sellerStatus || "NOT_APPLICABLE",
        isBanned: user.isBanned === true,
        createdAt: user.createdAt || null,
        updatedAt: user.updatedAt || null,
      }));

      return res.status(200).json({
        success: true,
        message: "Users retrieved successfully",
        data: formattedUsers,
        pagination: {
          currentPage: page,
          limit,
          totalUsers,
          totalPages,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1,
        },
      });
    } catch (error) {
      console.error("Get users error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to retrieve users",
      });
    }
  },
);

// PATCH block/unblock a user
router.patch(
  "/:userId/ban",
  requireAuth,
  authorizeRoles("ADMIN"),
  async (req: Request, res: Response) => {
    try {
      const userIdParam = req.params.userId;

      const userId = Array.isArray(userIdParam) ? userIdParam[0] : userIdParam;
      const { isBanned } = req.body;

      if (!userId) {
        return res.status(400).json({
          success: false,
          message: "User ID is required",
        });
      }

      if (typeof isBanned !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "isBanned must be true or false",
        });
      }

      const db = getDB();
      const users = db.collection(COLLECTIONS.USERS);

      const user = await users.findOne(buildUserIdQuery(userId));

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      if (user.role === "ADMIN") {
        return res.status(403).json({
          success: false,
          message: "Admin accounts cannot be blocked",
        });
      }

      const now = new Date();

      await users.updateOne(
        { _id: user._id },
        {
          $set: {
            isBanned,
            updatedAt: now,
            ...(isBanned ? { bannedAt: now } : { bannedAt: null }),
          },
        },
      );

      return res.status(200).json({
        success: true,
        message: isBanned
          ? "User account blocked successfully"
          : "User account unblocked successfully",
        data: {
          userId,
          isBanned,
        },
      });
    } catch (error) {
      console.error("Update user ban status error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to update user account status",
      });
    }
  },
);

export default router;
