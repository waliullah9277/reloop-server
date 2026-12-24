import type { Request, Response } from "express";

import { getBuyerDashboardOverview } from "./buyer-dashboard.service.js";

export async function getBuyerDashboardOverviewController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to view your dashboard",
      });
    }

    const result = await getBuyerDashboardOverview(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "Buyer dashboard overview retrieved successfully",
      data: result,
    });
  } catch (error) {
    console.error("Buyer dashboard overview error:", error);

    return res.status(500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Failed to retrieve buyer dashboard overview",
    });
  }
}
