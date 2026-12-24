import type { Request, Response } from "express";

import {
  AdminReportsServiceError,
  getAdminReports,
} from "./admin.reports.service.js";

export async function getAdminReportsController(req: Request, res: Response) {
  try {
    const reports = await getAdminReports(req.query.range);

    return res.status(200).json({
      success: true,
      message: "Admin reports retrieved successfully",
      data: reports,
    });
  } catch (error) {
    if (error instanceof AdminReportsServiceError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Admin reports error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve admin reports",
    });
  }
}
