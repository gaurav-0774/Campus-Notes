import express from "express";
import fs from "fs/promises";
import mongoose from "mongoose";
import path from "path";
import { requireAuth } from "../middleware/auth.js";
import { uploadMiddleware } from "../middleware/upload.js";
import { Post, POST_TYPES } from "../models/Post.js";
import { formatPost, normalizeTags } from "../utils/formatters.js";
import {
  deleteStoredFile,
  saveUploadedFile,
  UPLOADS_DIR,
} from "../utils/storage.js";

const router = express.Router();

function ensureDbReady(res) {
  if (mongoose.connection.readyState !== 1) {
    res
      .status(503)
      .json({ message: "Database is currently unavailable." });
    return false;
  }
  return true;
}

async function findOwnedPost(req, res, actionLabel) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ message: "Invalid post ID." });
    return null;
  }

  const post = await Post.findById(req.params.id);
  if (!post) {
    res.status(404).json({ message: "Post not found." });
    return null;
  }

  if (!post.uploader.equals(req.user._id)) {
    res.status(403).json({
      message: `You are not allowed to ${actionLabel} another student's post.`,
    });
    return null;
  }

  return post;
}

router.get("/", async (_req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const posts = await Post.find({ isArchived: { $ne: true } })
      .sort({ createdAt: -1 })
      .populate("uploader", "name course year avatar")
      .lean();

    return res.status(200).json({
      posts: posts.map(formatPost),
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/mine", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const status = String(req.query.status || "active").toLowerCase();
    if (status !== "active" && status !== "archived") {
      return res.status(400).json({
        message: "Invalid status filter. Use 'active' or 'archived'.",
      });
    }

    const filter = {
      uploader: req.user._id,
      isArchived: status === "archived" ? true : { $ne: true },
    };

    const posts = await Post.find(filter)
      .sort({ createdAt: -1 })
      .populate("uploader", "name course year avatar")
      .lean();

    return res.status(200).json({
      posts: posts.map(formatPost),
    });
  } catch (error) {
    return next(error);
  }
});

router.post(
  "/",
  requireAuth,
  uploadMiddleware.single("file"),
  async (req, res, next) => {
    try {
      if (!ensureDbReady(res)) return;

      const title = req.body.title?.trim();
      const subject = req.body.subject?.trim();
      const course = req.body.course?.trim();
      const year = req.body.year?.trim();
      const type = req.body.type?.trim();

      if (!title || !subject || !course || !year || !type) {
        return res.status(400).json({
          message: "Title, subject, course, year, and type are all required.",
        });
      }

      if (!POST_TYPES.includes(type)) {
        return res.status(400).json({
          message: "Post type must be either 'Notes' or 'Question Paper'.",
        });
      }

      if (!req.file) {
        return res.status(400).json({
          message: "Please attach a PDF or image file (max 10MB).",
        });
      }

      const customTags = normalizeTags(req.body.tags);
      const tags =
        customTags.length > 0
          ? customTags
          : normalizeTags([type, subject, course, year]);

      const stored = await saveUploadedFile(req.file, "campusnotes");

      const createdPost = await Post.create({
        title,
        subject,
        course,
        year,
        type,
        tags,
        isArchived: false,
        fileUrl: stored.fileUrl,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        fileSize: req.file.size,
        storage: stored.storage,
        cloudinaryPublicId: stored.cloudinaryPublicId,
        uploader: req.user._id,
      });

      const populated = await Post.findById(createdPost._id)
        .populate("uploader", "name course year avatar")
        .lean();

      return res.status(201).json({
        post: formatPost(populated),
      });
    } catch (error) {
      if (error.name === "ValidationError") {
        const firstMessage = Object.values(error.errors)[0]?.message;
        return res
          .status(400)
          .json({ message: firstMessage || "Invalid post data." });
      }
      return next(error);
    }
  }
);

router.put("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const post = await findOwnedPost(req, res, "edit");
    if (!post) return;

    const title = req.body.title?.trim();
    const subject = req.body.subject?.trim();
    const type = req.body.type?.trim();

    if (!title || !subject || !type) {
      return res.status(400).json({
        message: "Title, subject, and type are required.",
      });
    }

    if (title.length > 140) {
      return res
        .status(400)
        .json({ message: "Title cannot exceed 140 characters." });
    }

    if (subject.length > 80) {
      return res
        .status(400)
        .json({ message: "Subject cannot exceed 80 characters." });
    }

    if (!POST_TYPES.includes(type)) {
      return res.status(400).json({
        message: "Post type must be either 'Notes' or 'Question Paper'.",
      });
    }

    const parsedTags = normalizeTags(req.body.tags);

    post.title = title;
    post.subject = subject;
    post.type = type;
    post.tags =
      parsedTags.length > 0
        ? parsedTags
        : normalizeTags([type, subject, post.course, post.year]);

    await post.save();

    const populated = await Post.findById(post._id)
      .populate("uploader", "name course year avatar")
      .lean();

    return res.status(200).json({
      post: formatPost(populated),
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const firstMessage = Object.values(error.errors)[0]?.message;
      return res
        .status(400)
        .json({ message: firstMessage || "Invalid post data." });
    }
    return next(error);
  }
});

router.patch("/:id/archive", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const post = await findOwnedPost(req, res, "archive");
    if (!post) return;

    post.isArchived = !post.isArchived;
    await post.save();

    const populated = await Post.findById(post._id)
      .populate("uploader", "name course year avatar")
      .lean();

    return res.status(200).json({
      post: formatPost(populated),
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const post = await findOwnedPost(req, res, "delete");
    if (!post) return;

    const fileMeta = {
      storage: post.storage,
      fileUrl: post.fileUrl,
      cloudinaryPublicId: post.cloudinaryPublicId,
      mimeType: post.mimeType,
    };

    await post.deleteOne();
    await deleteStoredFile(fileMeta);

    return res.status(200).json({
      message: "Post deleted successfully.",
      id: post._id,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id/download", async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = await Post.findById(req.params.id).lean();
    if (!post) {
      return res.status(404).json({ message: "Post not found." });
    }

    if (post.storage === "local") {
      const safeName = path.basename(post.fileUrl);
      const localPath = path.join(UPLOADS_DIR, safeName);
      await fs.access(localPath);
      return res.download(localPath, post.fileName);
    }

    const remoteResponse = await fetch(post.fileUrl);
    if (!remoteResponse.ok) {
      return res.status(502).json({ message: "Unable to download remote file." });
    }

    const arrayBuffer = await remoteResponse.arrayBuffer();
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(post.fileName)}"`
    );
    res.setHeader("Content-Type", post.mimeType || "application/octet-stream");
    return res.send(Buffer.from(arrayBuffer));
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(404).json({ message: "Uploaded file not found on disk." });
    }
    return next(error);
  }
});

export default router;
