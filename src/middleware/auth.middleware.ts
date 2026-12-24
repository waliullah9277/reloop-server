import type { Request, Response, NextFunction } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";

import { getDB } from "../config/db.js";
import { COLLECTIONS } from "../config/collections.js";

/**
 * Better Auth JWT configuration.
 *
 * AUTH_* variables can override these values.
 * By default, Better Auth uses BETTER_AUTH_URL as issuer and audience.
 */
const authBaseUrl = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "");

const jwksUrl =
  process.env.AUTH_JWKS_URL ||
  (authBaseUrl ? `${authBaseUrl}/api/auth/jwks` : undefined);

const issuer = process.env.AUTH_ISSUER || authBaseUrl;
const audience = process.env.AUTH_AUDIENCE || authBaseUrl;

if (!jwksUrl || !issuer || !audience) {
  throw new Error(
    "JWT configuration is missing. Set BETTER_AUTH_URL or the AUTH_JWKS_URL, AUTH_ISSUER and AUTH_AUDIENCE variables.",
  );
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

/**
 * Normalize role values from MongoDB.
 * Supports both lowercase and uppercase stored values.
 */
function normalizeRole(value: unknown): UserRole {
  const role = String(value || "USER").toUpperCase();

  if (role === "ADMIN" || role === "SELLER" || role === "USER") {
    return role;
  }

  // Unknown roles never receive elevated permissions.
  return "USER";
}

/**
 * Resolve seller status from the current database record.
 */
function normalizeSellerStatus(value: unknown, role: UserRole): SellerStatus {
  if (role !== "SELLER") {
    return "NOT_APPLICABLE";
  }

  const status = String(value || "PENDING").toUpperCase();

  if (status === "APPROVED") {
    return "APPROVED";
  }

  if (status === "REJECTED") {
    return "REJECTED";
  }

  return "PENDING";
}

/**
 * Verify JWT and load the latest user account from MongoDB.
 *
 * Important:
 * - JWT proves identity.
 * - MongoDB provides the current role and seller status.
 * - Client-side role values are never trusted.
 */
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

    if (typeof payload.sub !== "string" || !payload.sub.trim()) {
      return res.status(401).json({
        success: false,
        message: "Invalid token payload",
      });
    }

    const userId = payload.sub;

    /**
     * Better Auth MongoDB records may be found by:
     * - id
     * - string _id
     * - ObjectId _id
     */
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

    /**
     * Always use the current database role.
     * Do not trust the role claim from an old JWT.
     */
    const currentRole = normalizeRole(currentUser.role);

    const currentSellerStatus = normalizeSellerStatus(
      currentUser.sellerStatus,
      currentRole,
    );

    req.authUser = {
      id: userId,
      email:
        typeof currentUser.email === "string"
          ? currentUser.email
          : typeof payload.email === "string"
            ? payload.email
            : undefined,
      role: currentRole,
      sellerStatus: currentSellerStatus,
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

/**
 * Role-based authorization.
 *
 * The role comes from the latest MongoDB user record,
 * populated by requireAuth.
 */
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
