import type { Request, Response } from "express";

import { notifyUserSafely } from "../notifications/notifications.events.js";

import {
  createOrder,
  getMyOrders,
  getOrderById,
  getSellerOrders,
  updateSellerOrderStatus,
  markOrderAsDelivered,
  OrderServiceError,
} from "./orders.service.js";

function handleOrderError(error: unknown, res: Response, fallback: string) {
  if (error instanceof OrderServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  console.error(fallback, error);

  return res.status(500).json({
    success: false,
    message: fallback,
  });
}

function getOrderId(req: Request) {
  return Array.isArray(req.params.orderId)
    ? req.params.orderId[0]
    : req.params.orderId;
}

// ==========================================
// BUYER: CREATE ORDER
// ==========================================

export async function createOrderController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to place an order",
      });
    }

    const order = await createOrder(req.authUser.id, req.body);

    // Notify seller.
    await notifyUserSafely({
      userId: String(order.sellerId || ""),
      type: "ORDER_PLACED",
      title: "New order received",
      message: `${order.buyerName || "A buyer"} placed an order for ${order.product?.title || "your product"}.`,
      href: "/dashboard/seller/orders",
      entityId: order.id,
      eventKey: `order-${order.id}-placed-seller`,
    });

    return res.status(201).json({
      success: true,
      message: "Your order has been placed successfully",
      data: order,
    });
  } catch (error) {
    return handleOrderError(error, res, "Failed to place order");
  }
}

// ==========================================
// BUYER: GET MY ORDERS
// ==========================================

export async function getMyOrdersController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to view your orders",
      });
    }

    const result = await getMyOrders(
      req.authUser.id,
      req.query.page,
      req.query.limit,
    );

    return res.status(200).json({
      success: true,
      message: "Your orders fetched successfully",
      data: result,
    });
  } catch (error) {
    return handleOrderError(error, res, "Failed to fetch your orders");
  }
}

// ==========================================
// BUYER: MARK AS DELIVERED
// ==========================================

export async function markOrderAsDeliveredController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to update this order",
      });
    }

    const order = await markOrderAsDelivered(req.authUser.id, getOrderId(req));

    // Notify seller after buyer confirms delivery.
    await notifyUserSafely({
      userId: String(order.sellerId || ""),
      type: "ORDER_DELIVERED",
      title: "Order delivered",
      message: `The buyer confirmed delivery of ${order.product?.title || "your product"}.`,
      href: "/dashboard/seller/orders",
      entityId: order.id,
      eventKey: `order-${order.id}-delivered-seller`,
    });

    return res.status(200).json({
      success: true,
      message: "Order marked as delivered successfully",
      data: order,
    });
  } catch (error) {
    return handleOrderError(error, res, "Failed to mark order as delivered");
  }
}

// ==========================================
// BUYER / SELLER / ADMIN: GET ORDER DETAILS
// ==========================================

export async function getOrderByIdController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to view this order",
      });
    }

    const order = await getOrderById(
      getOrderId(req),
      req.authUser.id,
      req.authUser.role,
    );

    return res.status(200).json({
      success: true,
      message: "Order details fetched successfully",
      data: order,
    });
  } catch (error) {
    return handleOrderError(error, res, "Failed to fetch order details");
  }
}

// ==========================================
// SELLER: GET MY ORDERS
// ==========================================

export async function getSellerOrdersController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to view seller orders",
      });
    }

    const result = await getSellerOrders(
      req.authUser.id,
      req.query.page,
      req.query.limit,
      req.query.status,
    );

    return res.status(200).json({
      success: true,
      message: "Seller orders fetched successfully",
      data: result,
    });
  } catch (error) {
    return handleOrderError(error, res, "Failed to fetch seller orders");
  }
}

// ==========================================
// SELLER: UPDATE ORDER STATUS
// ==========================================

export async function updateSellerOrderStatusController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to update this order",
      });
    }

    const order = await updateSellerOrderStatus(
      req.authUser.id,
      getOrderId(req),
      req.body?.status,
    );

    // Notify buyer whenever seller changes order status.
    const nextStatus = String(order.status || "UPDATED").toUpperCase();

    await notifyUserSafely({
      userId: String(order.buyerId || ""),
      type: "ORDER_STATUS_UPDATED",
      title: `Order ${nextStatus.toLowerCase()}`,
      message: `Your order for ${order.product?.title || "a product"} is now ${nextStatus.toLowerCase()}.`,
      href: `/dashboard/buyer/orders/${order.id}`,
      entityId: order.id,
      eventKey: `order-${order.id}-status-${nextStatus}-buyer`,
    });

    return res.status(200).json({
      success: true,
      message: "Order status updated successfully",
      data: order,
    });
  } catch (error) {
    return handleOrderError(error, res, "Failed to update order status");
  }
}
