import type { Request, Response } from "express";
import { getAdminDashboardStats } from "./admin.dashboard.service.js";

export async function getAdminDashboardStatsController(
  _req: Request,
  res: Response,
) {
  try {
    const stats = await getAdminDashboardStats();

    return res.status(200).json({
      success: true,
      message: "Admin dashboard statistics retrieved successfully",
      data: stats,
    });
  } catch (error) {
    console.error("Admin dashboard statistics error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve admin dashboard statistics",
    });
  }
}
