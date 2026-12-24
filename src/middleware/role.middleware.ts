import type { Request, Response, NextFunction } from "express";

export function requireApprovedSeller(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!req.authUser) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  if (req.authUser.role !== "SELLER") {
    return res.status(403).json({
      success: false,
      message: "Only sellers can access this resource",
    });
  }

  if (req.authUser.sellerStatus !== "APPROVED") {
    return res.status(403).json({
      success: false,
      code: "SELLER_NOT_APPROVED",
      message:
        req.authUser.sellerStatus === "REJECTED"
          ? "Your seller application has been rejected"
          : "Your seller account is waiting for admin approval",
      sellerStatus: req.authUser.sellerStatus,
    });
  }

  return next();
}
