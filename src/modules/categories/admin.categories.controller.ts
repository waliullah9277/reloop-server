import type { Request, Response } from "express";

import {
  createCategory,
  getCategories,
  getCategoryById,
  updateCategory,
  updateCategoryStatus,
  deleteCategory,
  CategoryInUseError,
} from "./admin.categories.service.js";

/* -------------------------------------------------------
   ERROR HELPERS
------------------------------------------------------- */

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

function getErrorStatus(error: unknown) {
  const message = getErrorMessage(error);

  if (error instanceof CategoryInUseError) {
    return 409;
  }

  if (message === "Category not found") {
    return 404;
  }

  if (message === "Invalid category ID") {
    return 400;
  }

  if (
    message === "Category already exists" ||
    message === "Category name is required" ||
    message === "Invalid category status filter"
  ) {
    return 400;
  }

  return 500;
}

/* -------------------------------------------------------
   CREATE CATEGORY
------------------------------------------------------- */

export async function createCategoryController(req: Request, res: Response) {
  try {
    const name = typeof req.body.name === "string" ? req.body.name : "";

    const description =
      typeof req.body.description === "string" ? req.body.description : "";

    if (!name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Category name is required",
      });
    }

    const category = await createCategory({
      name,
      description,
      imageBuffer: req.file?.buffer,
    });

    return res.status(201).json({
      success: true,
      message: "Category created successfully",
      data: category,
    });
  } catch (error) {
    console.error("Create category error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

/* -------------------------------------------------------
   GET ALL CATEGORIES
------------------------------------------------------- */

export async function getCategoriesController(req: Request, res: Response) {
  try {
    const result = await getCategories({
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      status: req.query.status,
    });

    return res.status(200).json({
      success: true,
      message: "Categories retrieved successfully",
      data: result.categories,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Get categories error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

/* -------------------------------------------------------
   GET SINGLE CATEGORY
------------------------------------------------------- */

export async function getCategoryByIdController(req: Request, res: Response) {
  try {
    const categoryId = req.params.id;

    if (typeof categoryId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const category = await getCategoryById(categoryId);

    return res.status(200).json({
      success: true,
      message: "Category retrieved successfully",
      data: category,
    });
  } catch (error) {
    console.error("Get category error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

/* -------------------------------------------------------
   UPDATE CATEGORY
------------------------------------------------------- */

export async function updateCategoryController(req: Request, res: Response) {
  try {
    const categoryId = req.params.id;

    if (typeof categoryId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const name = typeof req.body.name === "string" ? req.body.name : undefined;

    const description =
      typeof req.body.description === "string"
        ? req.body.description
        : undefined;

    if (name === undefined && description === undefined && !req.file) {
      return res.status(400).json({
        success: false,
        message: "At least one field is required to update",
      });
    }

    const category = await updateCategory(categoryId, {
      name,
      description,
      imageBuffer: req.file?.buffer,
    });

    return res.status(200).json({
      success: true,
      message: "Category updated successfully",
      data: category,
    });
  } catch (error) {
    console.error("Update category error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

/* -------------------------------------------------------
   ACTIVATE / DEACTIVATE CATEGORY
------------------------------------------------------- */

export async function updateCategoryStatusController(
  req: Request,
  res: Response,
) {
  try {
    const categoryId = req.params.id;

    if (typeof categoryId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const { isActive } = req.body;

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false",
      });
    }

    const category = await updateCategoryStatus(categoryId, isActive);

    return res.status(200).json({
      success: true,
      message: isActive
        ? "Category activated successfully"
        : "Category deactivated successfully",
      data: category,
    });
  } catch (error) {
    console.error("Update category status error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

/* -------------------------------------------------------
   DELETE CATEGORY — PROTECTED
------------------------------------------------------- */

export async function deleteCategoryController(req: Request, res: Response) {
  try {
    const categoryId = req.params.id;

    if (typeof categoryId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const result = await deleteCategory(categoryId);

    return res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    console.error("Delete category error:", error);

    // Give the frontend an explicit conflict response
    // and the number of attached listings.
    if (error instanceof CategoryInUseError) {
      return res.status(409).json({
        success: false,
        message: error.message,
        data: {
          listingCount: error.listingCount,
        },
      });
    }

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}
