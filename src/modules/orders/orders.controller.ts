import type { Request, Response } from "express";

import {
  createOrder,
  getMyOrders,
  getOrderById,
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

export async function createOrderController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to place an order",
      });
    }

    const order = await createOrder(req.authUser.id, req.body);

    return res.status(201).json({
      success: true,
      message: "Your order has been placed successfully",
      data: order,
    });
  } catch (error) {
    return handleOrderError(error, res, "Failed to place order");
  }
}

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

export async function getOrderByIdController(req: Request, res: Response) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please login to view this order",
      });
    }

    const orderId = Array.isArray(req.params.orderId)
      ? req.params.orderId[0]
      : req.params.orderId;

    const order = await getOrderById(
      orderId,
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
