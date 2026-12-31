import "dotenv/config";
import cors from "cors";
import express from "express";
import fs from "fs";
import mongoose from "mongoose";
import multer from "multer";
import { isCloudinaryConfigured } from "./config/cloudinary.js";
import { connectDB } from "./config/db.js";
import { startStoryCleanupJob } from "./jobs/storyCleanup.js";
import {
  apiLimiter,
  helmetMiddleware,
  sanitizeInputs,
} from "./middleware/security.js";
import { Post } from "./models/Post.js";
import { Report } from "./models/Report.js";
import { Story } from "./models/Story.js";
import { StoryMediaCleanup } from "./models/StoryMediaCleanup.js";
import { StoryReply } from "./models/StoryReply.js";
import adminRoutes from "./routes/admin.js";
import authRoutes from "./routes/auth.js";
import commentRoutes from "./routes/comments.js";
import postRoutes from "./routes/posts.js";
import storyRoutes from "./routes/stories.js";
import userRoutes from "./routes/users.js";
import { FRIENDLY_SERVER_ERROR } from "./utils/http.js";
import { UPLOADS_DIR } from "./utils/storage.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const isProduction = process.env.NODE_ENV === "production";

app.set("trust proxy", 1);

if (!isProduction) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

app.use(helmetMiddleware);

const clientUrlOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const devOrigins = isProduction
  ? []
  : [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:4173",
      "http://127.0.0.1:4173",
    ];

const androidWebViewOrigins = [
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
];

const vercelProductionOrigins = [
  "https://campus-notes-cyan.vercel.app",
  "https://campus-notes-chi.vercel.app",
];

const allowedOrigins = Array.from(
  new Set([
    ...clientUrlOrigins,
    ...devOrigins,
    ...androidWebViewOrigins,
    ...vercelProductionOrigins,
  ])
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const corsError = new Error(`Origin ${origin} not allowed by CORS`);
      corsError.status = 403;
      corsError.publicMessage = "You don't have permission to do that.";
      return callback(corsError);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));
app.use(sanitizeInputs);

if (!isProduction) {
  app.use("/uploads", express.static(UPLOADS_DIR));
}

app.get("/api/health", async (_req, res) => {
  if (mongoose.connection.readyState !== 1) {
    await Promise.race([
      connectDB(),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  }

  const isConnected = mongoose.connection.readyState === 1;
  if (isConnected) {
    return res.status(200).json({ status: "ok" });
  }
  return res.status(503).json({ message: FRIENDLY_SERVER_ERROR });
});

app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/posts", postRoutes);
app.use("/api/stories", storyRoutes);
app.use("/api/comments", commentRoutes);
app.use("/api/admin", adminRoutes);

app.use("/api/*", (_req, res) => {
  res.status(404).json({ message: "Not found" });
});

const UNSAFE_ERROR_PATTERN =
  /(mongo|mongoose|econn|enotfound|etimedout|cast to|objectid|jwt_secret|\.env|stack|https?:\/\/|127\.0\.0\.1|localhost:\d+|[a-z]:\\|\/src\/)/i;

function pickFriendlyMessage(statusCode, rawMessage, fallback) {
  if (
    rawMessage &&
    typeof rawMessage === "string" &&
    !UNSAFE_ERROR_PATTERN.test(rawMessage)
  ) {
    return rawMessage;
  }
  return fallback;
}

app.use((err, req, res, _next) => {
  console.error("[Server Error]", {
    method: req.method,
    path: req.originalUrl,
    err,
  });

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      const isAvatarRoute = req.originalUrl?.includes("/users/me");
      const isStoryRoute = req.originalUrl?.includes("/stories");
      return res.status(400).json({
        message: isAvatarRoute
          ? "Avatar image is too large. Maximum allowed size is 2MB."
          : isStoryRoute
            ? "Story image is too large. Maximum allowed size is 5MB."
            : "File is too large. Maximum allowed size is 10MB.",
      });
    }
    return res.status(400).json({
      message: "Please upload a supported file and try again.",
    });
  }

  if (err.type === "entity.too.large") {
    return res.status(413).json({
      message: "The submitted data is too large. Please shorten it and try again.",
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      message: "Please check your input and try again.",
    });
  }

  if (err?.name === "ValidationError") {
    const firstMessage = Object.values(err.errors || {})[0]?.message;
    return res.status(400).json({
      message: pickFriendlyMessage(
        400,
        firstMessage,
        "Please check your input and try again."
      ),
    });
  }

  if (err?.name === "CastError") {
    return res.status(404).json({ message: "Not found" });
  }

  if (err?.code === 11000) {
    return res.status(409).json({ message: "This record already exists." });
  }

  const statusCode =
    Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
      ? err.status
      : 500;

  if (statusCode >= 500) {
    return res.status(statusCode).json({ message: FRIENDLY_SERVER_ERROR });
  }

  if (statusCode === 401) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  if (statusCode === 403) {
    return res.status(403).json({
      message: err?.publicMessage || "You don't have permission to do that.",
    });
  }

  if (statusCode === 404) {
    return res.status(404).json({ message: "Not found" });
  }

  return res.status(statusCode).json({
    message: pickFriendlyMessage(
      statusCode,
      err?.publicMessage || err?.message,
      "Please check your input and try again."
    ),
  });
});

async function startServer() {
  if (isProduction) {
    if (!isCloudinaryConfigured()) {
      console.error(
        "Production startup error: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required when NODE_ENV=production."
      );
      process.exit(1);
    }
    if (!process.env.JWT_SECRET?.trim()) {
      console.error(
        "Production startup error: JWT_SECRET is required when NODE_ENV=production."
      );
      process.exit(1);
    }
  }

  const connected = await connectDB();
  if (connected) {
    await Promise.all([
      Post.syncIndexes(),
      Report.syncIndexes(),
      Story.syncIndexes(),
      StoryMediaCleanup.syncIndexes(),
      StoryReply.syncIndexes(),
    ]).catch((err) => {
      console.error("Failed to sync indexes:", err.message);
    });
    startStoryCleanupJob();
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
