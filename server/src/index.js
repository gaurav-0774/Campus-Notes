import "dotenv/config";
import cors from "cors";
import express from "express";
import fs from "fs";
import mongoose from "mongoose";
import multer from "multer";
import { connectDB } from "./config/db.js";
import {
  apiLimiter,
  helmetMiddleware,
  sanitizeInputs,
} from "./middleware/security.js";
import { Post } from "./models/Post.js";
import { Report } from "./models/Report.js";
import adminRoutes from "./routes/admin.js";
import authRoutes from "./routes/auth.js";
import commentRoutes from "./routes/comments.js";
import postRoutes from "./routes/posts.js";
import userRoutes from "./routes/users.js";
import { UPLOADS_DIR } from "./utils/storage.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use(helmetMiddleware);

const allowedOrigins = Array.from(
  new Set(
    [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:4173",
      "http://127.0.0.1:4173",
      process.env.CLIENT_URL,
    ].filter(Boolean)
  )
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));
app.use(sanitizeInputs);

app.use("/uploads", express.static(UPLOADS_DIR));

app.get("/api/health", async (_req, res) => {
  if (mongoose.connection.readyState !== 1) {
    await Promise.race([
      connectDB(),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  }

  const isConnected = mongoose.connection.readyState === 1;
  if (isConnected) {
    return res.status(200).json({ status: "ok", db: "connected" });
  }
  return res.status(503).json({ status: "error", db: "disconnected" });
});

app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/posts", postRoutes);
app.use("/api/comments", commentRoutes);
app.use("/api/admin", adminRoutes);

app.use("/api/*", (_req, res) => {
  res.status(404).json({ message: "API endpoint not found." });
});

app.use((err, req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      const isAvatarRoute = req.originalUrl?.includes("/users/me");
      return res.status(400).json({
        message: isAvatarRoute
          ? "Avatar image is too large. Maximum allowed size is 2MB."
          : "File is too large. Maximum allowed size is 10MB.",
      });
    }
    return res.status(400).json({ message: err.message });
  }

  if (err.type === "entity.too.large") {
    return res.status(413).json({
      message: "Request payload too large.",
    });
  }

  console.error(err);
  const statusCode = err.status || 500;
  return res.status(statusCode).json({
    message: err.message || "Internal server error",
  });
});

async function startServer() {
  const connected = await connectDB();
  if (connected) {
    await Promise.all([Post.syncIndexes(), Report.syncIndexes()]).catch(
      (err) => {
        console.error("Failed to sync indexes:", err.message);
      }
    );
  }
  app.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
