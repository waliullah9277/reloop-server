import type { Request, Response } from "express";

import { getActiveCategories } from "./admin.categories.service.js";

export async function getActiveCategoriesController(
  _req: Request,
  res: Response,
) {
  try {
    const categories = await getActiveCategories();

    return res.status(200).json({
      success: true,
      message: "Active categories fetched successfully",
      data: categories,
    });
  } catch (error) {
    console.error("Get active categories error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch active categories",
    });
  }
}
