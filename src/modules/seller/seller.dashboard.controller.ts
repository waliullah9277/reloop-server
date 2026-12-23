import type { Request, Response } from "express";
import { getSellerDashboardStats } from "./seller.dashboard.service.js";

export async function getSellerDashboardStatsController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "You are not authenticated",
      });
    }

    if (req.authUser.sellerStatus !== "APPROVED") {
      return res.status(403).json({
        success: false,
        message: "Your seller account is not approved yet",
      });
    }

    const stats = await getSellerDashboardStats(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "Seller dashboard statistics retrieved successfully",
      data: stats,
    });
  } catch (error) {
    console.error("Seller dashboard statistics error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve seller dashboard statistics",
    });
  }
}
