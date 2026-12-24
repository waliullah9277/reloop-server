import { ObjectId } from "mongodb";

import { getDB } from "../../config/db.js";
import { COLLECTIONS } from "../../config/collections.js";
import { optimizeImage } from "../../utils/image-optimizer.js";
import { uploadImageToImgBB } from "../../config/imgbb.js";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

type CategoryInput = {
  name: string;
  description?: string;
  imageBuffer?: Buffer;
};

/* -------------------------------------------------------
   CATEGORY IN USE ERROR
------------------------------------------------------- */

export class CategoryInUseError extends Error {
  listingCount: number;

  constructor(listingCount: number) {
    const label = listingCount === 1 ? "listing" : "listings";

    super(
      `Cannot delete this category because it is assigned to ${listingCount} ${label}. Reassign or remove those ${label} first.`,
    );

    this.name = "CategoryInUseError";
    this.listingCount = listingCount;
  }
}

/* -------------------------------------------------------
   HELPERS
------------------------------------------------------- */

function generateSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getPagination(pageValue: unknown, limitValue: unknown) {
  const requestedPage = Number(pageValue) || 1;
  const requestedLimit = Number(limitValue) || DEFAULT_LIMIT;

  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const limit =
    Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

async function uploadCategoryImage(imageBuffer: Buffer) {
  const optimizedImage = await optimizeImage(imageBuffer, {
    width: 600,
    height: 600,
    quality: 78,
  });

  return uploadImageToImgBB(
    optimizedImage,
    `reloop-category-${Date.now()}.webp`,
  );
}

/* -------------------------------------------------------
   CREATE CATEGORY
------------------------------------------------------- */

export async function createCategory(input: CategoryInput) {
  const db = getDB();
  const categories = db.collection(COLLECTIONS.CATEGORIES);

  const name = input.name.trim();
  const slug = generateSlug(name);

  if (!name || !slug) {
    throw new Error("Category name is required");
  }

  const existingCategory = await categories.findOne({
    $or: [
      { name: { $regex: `^${escapeRegex(name)}$`, $options: "i" } },
      { slug },
    ],
  });

  if (existingCategory) {
    throw new Error("Category already exists");
  }

  let image = null;

  if (input.imageBuffer) {
    image = await uploadCategoryImage(input.imageBuffer);
  }

  const now = new Date();

  const category = {
    name,
    slug,
    description: input.description?.trim() || "",
    imageUrl: image?.url || "",
    imageDeleteUrl: image?.deleteUrl || "",
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  const result = await categories.insertOne(category);

  return {
    id: result.insertedId.toString(),
    ...category,
  };
}

/* -------------------------------------------------------
   GET ALL CATEGORIES (ADMIN)
------------------------------------------------------- */

export async function getCategories(params: {
  page?: unknown;
  limit?: unknown;
  search?: unknown;
  status?: unknown;
}) {
  const db = getDB();
  const categories = db.collection(COLLECTIONS.CATEGORIES);

  const { page, limit, skip } = getPagination(params.page, params.limit);

  const query: Record<string, unknown> = {};

  const search = typeof params.search === "string" ? params.search.trim() : "";

  const status =
    typeof params.status === "string" ? params.status.toUpperCase() : "ALL";

  if (search) {
    query.$or = [
      {
        name: {
          $regex: escapeRegex(search),
          $options: "i",
        },
      },
      {
        description: {
          $regex: escapeRegex(search),
          $options: "i",
        },
      },
    ];
  }

  if (status === "ACTIVE") {
    query.isActive = true;
  } else if (status === "INACTIVE") {
    query.isActive = false;
  } else if (status !== "ALL") {
    throw new Error("Invalid category status filter");
  }

  const [totalCategories, result] = await Promise.all([
    categories.countDocuments(query),

    categories
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);

  const totalPages = Math.ceil(totalCategories / limit);

  return {
    categories: result.map((category) => ({
      ...category,
      id: category._id.toString(),
      _id: undefined,
    })),

    pagination: {
      currentPage: page,
      limit,
      totalCategories,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}

/* -------------------------------------------------------
   GET ACTIVE CATEGORIES (PUBLIC HOME PAGE)
------------------------------------------------------- */

export async function getActiveCategories() {
  const db = getDB();

  const categories = db.collection(COLLECTIONS.CATEGORIES);

  const result = await categories
    .find({ isActive: true })
    .project({
      name: 1,
      slug: 1,
      description: 1,
      imageUrl: 1,
      isActive: 1,
      createdAt: 1,
    })
    .sort({ createdAt: -1 })
    .toArray();

  return result.map((category) => ({
    id: category._id.toString(),
    name: category.name,
    slug: category.slug,
    description: category.description || "",
    imageUrl: category.imageUrl || "",
    isActive: category.isActive,
    createdAt: category.createdAt,
  }));
}

/* -------------------------------------------------------
   GET SINGLE CATEGORY
------------------------------------------------------- */

export async function getCategoryById(id: string) {
  if (!ObjectId.isValid(id)) {
    throw new Error("Invalid category ID");
  }

  const db = getDB();

  const category = await db.collection(COLLECTIONS.CATEGORIES).findOne({
    _id: new ObjectId(id),
  });

  if (!category) {
    throw new Error("Category not found");
  }

  return {
    ...category,
    id: category._id.toString(),
    _id: undefined,
  };
}

/* -------------------------------------------------------
   UPDATE CATEGORY
------------------------------------------------------- */

export async function updateCategory(
  id: string,
  input: Partial<CategoryInput>,
) {
  if (!ObjectId.isValid(id)) {
    throw new Error("Invalid category ID");
  }

  const db = getDB();

  const categories = db.collection(COLLECTIONS.CATEGORIES);

  const categoryId = new ObjectId(id);

  const existingCategory = await categories.findOne({
    _id: categoryId,
  });

  if (!existingCategory) {
    throw new Error("Category not found");
  }

  const updateData: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  if (typeof input.name === "string") {
    const name = input.name.trim();
    const slug = generateSlug(name);

    if (!name || !slug) {
      throw new Error("Category name is required");
    }

    const duplicate = await categories.findOne({
      _id: { $ne: categoryId },

      $or: [
        {
          name: {
            $regex: `^${escapeRegex(name)}$`,
            $options: "i",
          },
        },
        { slug },
      ],
    });

    if (duplicate) {
      throw new Error("Category already exists");
    }

    updateData.name = name;
    updateData.slug = slug;
  }

  if (typeof input.description === "string") {
    updateData.description = input.description.trim();
  }

  if (input.imageBuffer) {
    const image = await uploadCategoryImage(input.imageBuffer);

    updateData.imageUrl = image.url;
    updateData.imageDeleteUrl = image.deleteUrl;
  }

  await categories.updateOne({ _id: categoryId }, { $set: updateData });

  return getCategoryById(id);
}

/* -------------------------------------------------------
   ACTIVATE / DEACTIVATE CATEGORY
------------------------------------------------------- */

export async function updateCategoryStatus(id: string, isActive: boolean) {
  if (!ObjectId.isValid(id)) {
    throw new Error("Invalid category ID");
  }

  const db = getDB();

  const categories = db.collection(COLLECTIONS.CATEGORIES);

  const result = await categories.updateOne(
    { _id: new ObjectId(id) },

    {
      $set: {
        isActive,
        updatedAt: new Date(),
      },
    },
  );

  if (result.matchedCount === 0) {
    throw new Error("Category not found");
  }

  return getCategoryById(id);
}

/* -------------------------------------------------------
   DELETE CATEGORY — PROTECTED
------------------------------------------------------- */

export async function deleteCategory(id: string) {
  if (!ObjectId.isValid(id)) {
    throw new Error("Invalid category ID");
  }

  const db = getDB();

  const categories = db.collection(COLLECTIONS.CATEGORIES);
  const listings = db.collection(COLLECTIONS.LISTINGS);

  const categoryId = new ObjectId(id);

  // Step 1: Confirm category exists.
  const category = await categories.findOne({
    _id: categoryId,
  });

  if (!category) {
    throw new Error("Category not found");
  }

  // Step 2: Count every listing linked to this category.
  // Listing creation stores categoryId as a string.
  // ObjectId is also included for compatibility with legacy data.
  //
  // No status filter is applied. Pending, approved, rejected,
  // sold and other linked listings must all be considered.

  const attachedListingCount = await listings.countDocuments({
    categoryId: {
      $in: [id, categoryId],
    },
  });

  // Step 3: Block deletion when listings are attached.
  if (attachedListingCount > 0) {
    throw new CategoryInUseError(attachedListingCount);
  }

  // Step 4: Delete only when no listing references this category.
  const result = await categories.deleteOne({
    _id: categoryId,
  });

  if (result.deletedCount === 0) {
    throw new Error("Category not found");
  }

  return {
    id,
    message: "Category deleted successfully",
  };
}
