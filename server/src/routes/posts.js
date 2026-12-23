import express from "express";
import fs from "fs/promises";
import mongoose from "mongoose";
import path from "path";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { uploadMiddleware } from "../middleware/upload.js";
import { Comment } from "../models/Comment.js";
import { Post, POST_TYPES } from "../models/Post.js";
import { User } from "../models/User.js";
import { formatComment, formatPost, normalizeTags } from "../utils/formatters.js";
import {
  deleteStoredFile,
  saveUploadedFile,
  UPLOADS_DIR,
} from "../utils/storage.js";

const router = express.Router();
const PAGE_SIZE = 10;

function ensureDbReady(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({ message: "Database is currently unavailable." });
    return false;
  }
  return true;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

router.get("/", optionalAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const search = String(req.query.search || "").trim();
    const course = String(req.query.course || "").trim();
    const year = String(req.query.year || "").trim();
    const subject = String(req.query.subject || "").trim();
    const type = String(req.query.type || "").trim();
    const sortParam = String(req.query.sort || "newest").trim().toLowerCase();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);

    if (type && !POST_TYPES.includes(type)) {
      return res.status(400).json({
        message: "Invalid type filter. Use 'Notes' or 'Question Paper'.",
      });
    }

    const filter = { isArchived: { $ne: true } };

    if (course) {
      filter.course = new RegExp(`^${escapeRegex(course)}$`, "i");
    }
    if (year) {
      filter.year = new RegExp(`^${escapeRegex(year)}$`, "i");
    }
    if (subject) {
      filter.subject = new RegExp(`^${escapeRegex(subject)}$`, "i");
    }
    if (type) {
      filter.type = type;
    }
    if (search) {
      const terms = search.split(/\s+/).filter(Boolean);
      if (terms.length > 0) {
        filter.$and = terms.map((term) => {
          const rx = new RegExp(escapeRegex(term), "i");
          return {
            $or: [{ title: rx }, { subject: rx }, { tags: rx }],
          };
        });
      }
    }

    const sortStage =
      sortParam === "likes" || sortParam === "most_liked"
        ? { likesCount: -1, createdAt: -1 }
        : { createdAt: -1 };

    const skip = (page - 1) * PAGE_SIZE;

    const [posts, total, rawCourses, rawSubjects, rawYears] = await Promise.all([
      Post.find(filter)
        .sort(sortStage)
        .skip(skip)
        .limit(PAGE_SIZE)
        .populate("uploader", "name course year avatar")
        .lean(),
      Post.countDocuments(filter),
      Post.distinct("course", { isArchived: { $ne: true } }),
      Post.distinct("subject", { isArchived: { $ne: true } }),
      Post.distinct("year", { isArchived: { $ne: true } }),
    ]);

    const cleanSort = (arr) =>
      arr
        .map((v) => String(v || "").trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));

    return res.status(200).json({
      posts: posts.map((post) => formatPost(post, req.user)),
      total,
      page,
      hasMore: skip + posts.length < total,
      filterOptions: {
        courses: cleanSort(rawCourses),
        subjects: cleanSort(rawSubjects),
        years: cleanSort(rawYears),
      },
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
      posts: posts.map((post) => formatPost(post, req.user)),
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
        post: formatPost(populated, req.user),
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

router.get("/:id", optionalAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = await Post.findById(req.params.id)
      .populate("uploader", "name course year avatar")
      .lean();

    if (!post) {
      return res.status(404).json({ message: "Post not found." });
    }

    const isOwner = Boolean(
      req.user && post.uploader?._id && String(post.uploader._id) === String(req.user._id)
    );
    if (post.isArchived && !isOwner) {
      return res.status(404).json({ message: "Post not found." });
    }

    return res.status(200).json({
      post: formatPost(post, req.user),
    });
  } catch (error) {
    return next(error);
  }
});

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
      post: formatPost(populated, req.user),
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
      post: formatPost(populated, req.user),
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

    await Promise.all([
      post.deleteOne(),
      Comment.deleteMany({ post: post._id }),
      User.updateMany(
        { savedPosts: post._id },
        { $pull: { savedPosts: post._id } }
      ),
    ]);
    await deleteStoredFile(fileMeta);

    return res.status(200).json({
      message: "Post deleted successfully.",
      id: post._id,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/like", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const existing = await Post.findById(req.params.id).select(
      "isArchived likes"
    );
    if (!existing || existing.isArchived) {
      return res.status(404).json({ message: "Post not found." });
    }

    const alreadyLiked = Array.isArray(existing.likes)
      ? existing.likes.some((uid) => String(uid) === String(req.user._id))
      : false;

    const updated = await Post.findByIdAndUpdate(
      existing._id,
      alreadyLiked
        ? { $pull: { likes: req.user._id } }
        : { $addToSet: { likes: req.user._id } },
      { new: true }
    );

    const likesCount = Array.isArray(updated.likes) ? updated.likes.length : 0;
    if (updated.likesCount !== likesCount) {
      updated.likesCount = likesCount;
      await updated.save();
    }

    return res.status(200).json({
      postId: updated._id,
      liked: !alreadyLiked,
      likesCount,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/save", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = await Post.findById(req.params.id);
    if (!post || post.isArchived) {
      return res.status(404).json({ message: "Post not found." });
    }

    const alreadySaved = Array.isArray(req.user.savedPosts)
      ? req.user.savedPosts.some((pid) => String(pid) === String(post._id))
      : false;

    await User.findByIdAndUpdate(
      req.user._id,
      alreadySaved
        ? { $pull: { savedPosts: post._id } }
        : { $addToSet: { savedPosts: post._id } }
    );

    const savesCount = await User.countDocuments({ savedPosts: post._id });
    if (post.savesCount !== savesCount) {
      post.savesCount = savesCount;
      await post.save();
    }

    return res.status(200).json({
      postId: post._id,
      saved: !alreadySaved,
      savesCount,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id/comments", optionalAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = await Post.findById(req.params.id)
      .select("isArchived uploader")
      .lean();
    if (!post) {
      return res.status(404).json({ message: "Post not found." });
    }

    const isOwner = Boolean(
      req.user && String(post.uploader) === String(req.user._id)
    );
    if (post.isArchived && !isOwner) {
      return res.status(404).json({ message: "Post not found." });
    }

    const comments = await Comment.find({ post: post._id })
      .sort({ createdAt: -1 })
      .populate("author", "name course year avatar")
      .lean();

    return res.status(200).json({
      comments: comments.map(formatComment),
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/comments", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = await Post.findById(req.params.id);
    if (!post || post.isArchived) {
      return res.status(404).json({ message: "Post not found." });
    }

    const text = String(req.body.text || "").trim();
    if (!text) {
      return res.status(400).json({ message: "Comment cannot be empty." });
    }
    if (text.length > 300) {
      return res
        .status(400)
        .json({ message: "Comment cannot exceed 300 characters." });
    }

    const created = await Comment.create({
      post: post._id,
      author: req.user._id,
      text,
    });

    const commentsCount = await Comment.countDocuments({ post: post._id });
    post.commentsCount = commentsCount;
    await post.save();

    const populated = await Comment.findById(created._id)
      .populate("author", "name course year avatar")
      .lean();

    return res.status(201).json({
      comment: formatComment(populated),
      commentsCount,
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const firstMessage = Object.values(error.errors)[0]?.message;
      return res
        .status(400)
        .json({ message: firstMessage || "Invalid comment." });
    }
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
