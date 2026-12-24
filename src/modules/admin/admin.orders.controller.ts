import type { Request, Response } from "express";

import {
  AdminOrderServiceError,
  getAdminOrderById,
  getAdminOrders,
  getAdminOrdersSummary,
  getAdminPaymentById,
  getAdminPayments,
  refundAdminPayment,
} from "./admin.orders.service.js";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

function getErrorStatus(error: unknown) {
  if (error instanceof AdminOrderServiceError) {
    return error.statusCode;
  }

  return 500;
}

// ==========================================
// ADMIN: GET ALL ORDERS
// ==========================================

export async function getAdminOrdersController(req: Request, res: Response) {
  try {
    const result = await getAdminOrders({
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      status: req.query.status,
      paymentStatus: req.query.paymentStatus,
    });

    return res.status(200).json({
      success: true,
      message: "Orders retrieved successfully",
      data: result.orders,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Get admin orders error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

// ==========================================
// ADMIN: GET SINGLE ORDER
// ==========================================

export async function getAdminOrderByIdController(req: Request, res: Response) {
  try {
    const orderId = req.params.orderId;

    if (typeof orderId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID",
      });
    }

    const order = await getAdminOrderById(orderId);

    return res.status(200).json({
      success: true,
      message: "Order details retrieved successfully",
      data: order,
    });
  } catch (error) {
    console.error("Get admin order details error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

// ==========================================
// ADMIN: GET ORDER & PAYMENT SUMMARY
// ==========================================

export async function getAdminOrdersSummaryController(
  _req: Request,
  res: Response,
) {
  try {
    const summary = await getAdminOrdersSummary();

    return res.status(200).json({
      success: true,
      message: "Order and payment summary retrieved successfully",
      data: summary,
    });
  } catch (error) {
    console.error("Get admin order summary error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

// ==========================================
// ADMIN: GET ALL PAYMENTS
// ==========================================

export async function getAdminPaymentsController(req: Request, res: Response) {
  try {
    const result = await getAdminPayments({
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      status: req.query.status,
    });

    return res.status(200).json({
      success: true,
      message: "Payments retrieved successfully",
      data: result.payments,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Get admin payments error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

// ==========================================
// ADMIN: GET SINGLE PAYMENT
// ==========================================

export async function getAdminPaymentByIdController(
  req: Request,
  res: Response,
) {
  try {
    const paymentId = req.params.paymentId;

    if (typeof paymentId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID",
      });
    }

    const payment = await getAdminPaymentById(paymentId);

    return res.status(200).json({
      success: true,
      message: "Payment details retrieved successfully",
      data: payment,
    });
  } catch (error) {
    console.error("Get admin payment details error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}

// ==========================================
// ADMIN: REFUND PAYMENT
// ==========================================

export async function refundAdminPaymentController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Admin authentication is required",
      });
    }

    const paymentId = req.params.paymentId;

    if (typeof paymentId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid payment ID",
      });
    }

    const payment = await refundAdminPayment(
      paymentId,
      req.authUser.id,
      req.body?.reason,
    );

    const isRefunded = payment.status === "REFUNDED";

    return res.status(200).json({
      success: true,
      message: isRefunded
        ? "Payment refunded successfully"
        : "Refund request submitted to Stripe",
      data: payment,
    });
  } catch (error) {
    console.error("Admin payment refund error:", error);

    return res.status(getErrorStatus(error)).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
}
