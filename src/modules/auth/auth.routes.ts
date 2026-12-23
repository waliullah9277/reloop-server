import { Router, type Request, type Response } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";

const router = Router();

// GET current authenticated user
router.get("/me", requireAuth, (req: Request, res: Response) => {
  if (!req.authUser) {
    return res.status(401).json({
      success: false,
      message: "You are not authenticated",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Authentication verified successfully",
    data: {
      id: req.authUser.id,
      email: req.authUser.email,
      role: req.authUser.role,
      sellerStatus: req.authUser.sellerStatus,
    },
  });
});

export default router;
