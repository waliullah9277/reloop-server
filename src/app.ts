import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import authRoutes from "./modules/auth/auth.routes.js";
import sellerApplicationAdminRoutes from "./modules/sellerApplications/sellerApplications.admin.routes.js";
import adminDashboardRoutes from "./modules/admin/admin.dashboard.routes.js";
import adminListingsRoutes from "./modules/admin/admin.listings.routes.js";
import userManagementAdminRoutes from "./modules/userManagement/userManagement.admin.routes.js";
import sellerDashboardRoutes from "./modules/seller/seller.dashboard.routes.js";
import adminCategoriesRoutes from "./modules/categories/admin.categories.routes.js";
import publicCategoriesRoutes from "./modules/categories/public.categories.routes.js";
import sellerListingsRoutes from "./modules/seller/seller.listings.routes.js";
import publicListingsRoutes from "./modules/listings/public.listings.routes.js";
import ordersRoutes from "./modules/orders/orders.routes.js";
import sellerOrdersRoutes from "./modules/orders/seller.orders.routes.js";

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    credentials: true,
  }),
);

app.use(express.json());
app.use(morgan("dev"));

// API health check
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "ReLoop API is running",
    timestamp: new Date().toISOString(),
  });
});

// Authentication routes
app.use("/api", authRoutes);

// Admin dashboard routes
app.use("/api/admin/dashboard", adminDashboardRoutes);

// Admin seller application routes
app.use("/api/admin/seller-applications", sellerApplicationAdminRoutes);

// Admin user management routes
app.use("/api/admin/users", userManagementAdminRoutes);

// Admin listing management routes
app.use("/api/admin/listings", adminListingsRoutes);

// Seller dashboard routes
app.use("/api/seller/dashboard", sellerDashboardRoutes);

// Admin category routes
app.use("/api/admin/categories", adminCategoriesRoutes);

// Public category routes
app.use("/api/categories", publicCategoriesRoutes);

// Seller listing routes
app.use("/api/seller/listings", sellerListingsRoutes);

// Seller order management routes
app.use("/api/seller/orders", sellerOrdersRoutes);

// Public marketplace listings
app.use("/api/listings", publicListingsRoutes);

// Buyer orders
app.use("/api/orders", ordersRoutes);

export default app;
