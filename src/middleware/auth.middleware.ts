import type { Request, Response, NextFunction } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";

import { getDB } from "../config/db.js";
import { COLLECTIONS } from "../config/collections.js";

const jwksUrl = process.env.AUTH_JWKS_URL;
const issuer = process.env.AUTH_ISSUER;
const audience = process.env.AUTH_AUDIENCE;

if (!jwksUrl || !issuer || !audience) {
  throw new Error("JWT environment variables are missing");
}

const JWKS = createRemoteJWKSet(new URL(jwksUrl));

export type UserRole = "USER" | "SELLER" | "ADMIN";

export type SellerStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "NOT_APPLICABLE";

export interface AuthUser {
  id: string;
  email?: string;
  role: UserRole;
  sellerStatus: SellerStatus;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication token is required",
      });
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Invalid authorization header",
      });
    }

    const { payload } = await jwtVerify(token, JWKS, {
      issuer,
      audience,
      algorithms: ["EdDSA"],
    });

    const role = payload.role;

    if (
      typeof payload.sub !== "string" ||
      (role !== "USER" && role !== "SELLER" && role !== "ADMIN")
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid token payload",
      });
    }

    const userId = payload.sub;

    const userIdConditions: Record<string, unknown>[] = [
      { id: userId },
      { _id: userId },
    ];

    if (ObjectId.isValid(userId)) {
      userIdConditions.push({
        _id: new ObjectId(userId),
      });
    }

    const db = getDB();

    const currentUser = await db.collection(COLLECTIONS.USERS).findOne({
      $or: userIdConditions,
    });

    if (!currentUser) {
      return res.status(401).json({
        success: false,
        message: "User account not found",
      });
    }

    if (currentUser.isBanned === true) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_BANNED",
        message:
          "Your account has been blocked by the ReLoop administration team.",
      });
    }

    let sellerStatus: SellerStatus = "NOT_APPLICABLE";

    if (role === "SELLER") {
      sellerStatus =
        currentUser.sellerStatus === "APPROVED"
          ? "APPROVED"
          : currentUser.sellerStatus === "REJECTED"
            ? "REJECTED"
            : "PENDING";
    }

    req.authUser = {
      id: userId,
      email: typeof payload.email === "string" ? payload.email : undefined,
      role,
      sellerStatus,
    };

    return next();
  } catch (error) {
    console.error("Authentication middleware error:", error);

    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token",
    });
  }
}

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "You are not authenticated",
      });
    }

    if (!allowedRoles.includes(req.authUser.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to access this resource",
      });
    }

    return next();
  };
}
