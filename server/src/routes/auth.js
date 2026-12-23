import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

function signToken(userId) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured on the server.");
  }
  return jwt.sign({ userId }, secret, { expiresIn: "7d" });
}

function ensureDbReady(res) {
  if (mongoose.connection.readyState !== 1) {
    res
      .status(503)
      .json({ message: "Database is currently unavailable. Please try again." });
    return false;
  }
  return true;
}

router.post("/signup", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const name = req.body.name?.trim();
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;
    const course = req.body.course?.trim();
    const year = req.body.year?.trim();

    if (!name || !email || !password || !course || !year) {
      return res.status(400).json({
        message: "Name, email, password, course, and year are all required.",
      });
    }

    if (password.length < 6) {
      return res
        .status(400)
        .json({ message: "Password must be at least 6 characters long." });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res
        .status(409)
        .json({ message: "An account with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      course,
      year,
    });

    const token = signToken(user._id);
    return res.status(201).json({
      token,
      user: user.toPublicJSON(),
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const firstMessage = Object.values(error.errors)[0]?.message;
      return res
        .status(400)
        .json({ message: firstMessage || "Invalid signup details." });
    }
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ message: "An account with this email already exists." });
    }
    return next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required." });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const passwordMatches = await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const token = signToken(user._id);
    return res.status(200).json({
      token,
      user: user.toPublicJSON(),
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  return res.status(200).json({
    user: req.user.toPublicJSON(),
  });
});

export default router;
