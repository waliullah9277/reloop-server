import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import authRoutes from "./modules/auth/auth.routes.js";
import profileRoutes from "./modules/profile/profile.routes.js";

import sellerApplicationAdminRoutes from "./modules/sellerApplications/sellerApplications.admin.routes.js";
import sellerApplicationRoutes from "./modules/sellerApplications/sellerApplications.routes.js";

import adminDashboardRoutes from "./modules/admin/admin.dashboard.routes.js";
import adminListingsRoutes from "./modules/admin/admin.listings.routes.js";
import adminOrdersRoutes from "./modules/admin/admin.orders.routes.js";
import adminReviewsRoutes from "./modules/admin/admin.reviews.routes.js";
import adminReportsRoutes from "./modules/admin/admin.reports.routes.js";

import userManagementAdminRoutes from "./modules/userManagement/userManagement.admin.routes.js";

import sellerDashboardRoutes from "./modules/seller/seller.dashboard.routes.js";
import sellerProfileRoutes from "./modules/seller/seller.profile.routes.js";

import buyerProfileRoutes from "./modules/buyer/buyer.profile.routes.js";

import adminCategoriesRoutes from "./modules/categories/admin.categories.routes.js";
import publicCategoriesRoutes from "./modules/categories/public.categories.routes.js";

import sellerListingsRoutes from "./modules/seller/seller.listings.routes.js";
import publicListingsRoutes from "./modules/listings/public.listings.routes.js";

import ordersRoutes from "./modules/orders/orders.routes.js";
import sellerOrdersRoutes from "./modules/orders/seller.orders.routes.js";

import reviewsRoutes from "./modules/reviews/reviews.routes.js";
import sellerReviewsRoutes from "./modules/reviews/seller-reviews.routes.js";
import listingReviewsRoutes from "./modules/reviews/listing-reviews.routes.js";

import paymentsRoutes from "./modules/payments/payments.routes.js";
import wishlistRoutes from "./modules/wishlist/wishlist.routes.js";

import notificationsRoutes from "./modules/notifications/notifications.routes.js";

import { stripeWebhookController } from "./modules/payments/payments.controller.js";

import adminProfileRoutes from "./modules/admin/admin.profile.routes.js";

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    credentials: true,
  }),
);

/**
 * Stripe webhook must receive the raw request body.
 * Do not move this below express.json().
 */
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  stripeWebhookController,
);

// JSON parser for all other API routes.
app.use(express.json());

app.use(morgan("dev"));

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "ReLoop API is running",
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// AUTH ROUTES
// ==========================================

app.use("/api", authRoutes);

// ==========================================
// PROFILE IMAGE ROUTES
// ==========================================

app.use("/api/profile", profileRoutes);

// ==========================================
// NOTIFICATION ROUTES
// ==========================================

app.use("/api/notifications", notificationsRoutes);

// ==========================================
// ADMIN ROUTES
// ==========================================

app.use("/api/admin/dashboard", adminDashboardRoutes);
app.use("/api/admin/seller-applications", sellerApplicationAdminRoutes);
app.use("/api/admin/users", userManagementAdminRoutes);
app.use("/api/admin/listings", adminListingsRoutes);
app.use("/api/admin/orders", adminOrdersRoutes);
app.use("/api/admin/reviews", adminReviewsRoutes);
app.use("/api/admin/reports", adminReportsRoutes);
app.use("/api/admin/categories", adminCategoriesRoutes);
app.use("/api/admin/profile", adminProfileRoutes);

// ==========================================
// BUYER ROUTES
// ==========================================

app.use("/api/buyer/profile", buyerProfileRoutes);

// ==========================================
// SELLER APPLICATION & PROFILE ROUTES
// ==========================================

app.use("/api/seller-applications", sellerApplicationRoutes);
app.use("/api/seller/profile", sellerProfileRoutes);

// ==========================================
// SELLER ROUTES
// ==========================================

app.use("/api/seller/dashboard", sellerDashboardRoutes);
app.use("/api/seller/listings", sellerListingsRoutes);
app.use("/api/seller/orders", sellerOrdersRoutes);

// ==========================================
// PUBLIC MARKETPLACE ROUTES
// ==========================================

app.use("/api/categories", publicCategoriesRoutes);
app.use("/api/listings", publicListingsRoutes);
app.use("/api/listings", listingReviewsRoutes);

// ==========================================
// BUYER ORDER & REVIEW ROUTES
// ==========================================

app.use("/api/orders", ordersRoutes);
app.use("/api/reviews", reviewsRoutes);
app.use("/api/sellers", sellerReviewsRoutes);
app.use("/api/wishlist", wishlistRoutes);

// ==========================================
// STRIPE CHECKOUT ROUTES
// ==========================================

app.use("/api/payments", paymentsRoutes);

export default app;
