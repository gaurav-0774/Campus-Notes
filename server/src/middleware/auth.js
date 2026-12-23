import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

/**
 * Verifies the JWT Bearer token, attaches req.user, and rejects banned accounts.
 */
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ message: "Authentication required. Please log in." });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res
        .status(401)
        .json({ message: "Authentication required. Please log in." });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return res
        .status(500)
        .json({ message: "Server authentication configuration error." });
    }

    const decoded = jwt.verify(token, secret);
    const user = await User.findById(decoded.userId).select("-password");

    if (!user) {
      return res
        .status(401)
        .json({ message: "Session is no longer valid. Please log in again." });
    }

    if (user.isBanned) {
      return res.status(403).json({
        message: "Your account has been suspended",
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError"
    ) {
      return res
        .status(401)
        .json({ message: "Invalid or expired session. Please log in again." });
    }
    return next(error);
  }
}

/**
 * Allows only authenticated admin accounts; returns 403 otherwise.
 */
export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      message: "Admin access required.",
    });
  }
  return next();
}

/**
 * Attaches req.user when a valid non-banned JWT is provided; continues unauthenticated otherwise.
 */
export async function optionalAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return next();
    }

    const token = authHeader.slice(7).trim();
    const secret = process.env.JWT_SECRET;
    if (!token || !secret) {
      return next();
    }

    const decoded = jwt.verify(token, secret);
    const user = await User.findById(decoded.userId).select("-password");
    if (user && !user.isBanned) {
      req.user = user;
    }
    return next();
  } catch {
    return next();
  }
}
