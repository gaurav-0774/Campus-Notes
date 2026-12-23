import express from "express";
import fs from "fs/promises";
import mongoose from "mongoose";
import path from "path";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { uploadLimiter } from "../middleware/security.js";
import { uploadMiddleware, verifyPostFileMime } from "../middleware/upload.js";
import { Comment } from "../models/Comment.js";
import { Post, POST_TYPES } from "../models/Post.js";
import { Report, REPORT_REASONS } from "../models/Report.js";
import { User } from "../models/User.js";
import { asTrimmedString, formatComment, formatPost, normalizeTags } from "../utils/formatters.js";
import {
  deleteStoredFile,
  saveUploadedFile,
  UPLOADS_DIR,
} from "../utils/storage.js";

const router = express.Router();
const PAGE_SIZE = 10;
const AUTO_HIDE_REPORT_THRESHOLD = 5;

const VISIBLE_POST_FILTER = {
  isArchived: { $ne: true },
  isHidden: { $ne: true },
};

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

    const filter = { ...VISIBLE_POST_FILTER };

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
      Post.distinct("course", VISIBLE_POST_FILTER),
      Post.distinct("subject", VISIBLE_POST_FILTER),
      Post.distinct("year", VISIBLE_POST_FILTER),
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
  uploadLimiter,
  requireAuth,
  uploadMiddleware.single("file"),
  verifyPostFileMime,
  async (req, res, next) => {
    let stored = null;
    try {
      if (!ensureDbReady(res)) return;

      const title = asTrimmedString(req.body.title);
      const subject = asTrimmedString(req.body.subject);
      const course = asTrimmedString(req.body.course);
      const year = asTrimmedString(req.body.year);
      const type = asTrimmedString(req.body.type);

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
          message: "Please attach a PDF, JPG, PNG, or WEBP file (max 10MB).",
        });
      }

      const customTags = normalizeTags(req.body.tags);
      const tags =
        customTags.length > 0
          ? customTags
          : normalizeTags([type, subject, course, year]);

      stored = await saveUploadedFile(req.file, "campusnotes");

      const createdPost = await Post.create({
        title,
        subject,
        course,
        year,
        type,
        tags,
        isArchived: false,
        isHidden: false,
        fileUrl: stored.fileUrl,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        fileSize: req.file.size,
        storage: stored.storage,
        cloudinaryPublicId: stored.cloudinaryPublicId,
        cloudinaryResourceType: stored.cloudinaryResourceType || "",
        uploader: req.user._id,
      });

      const populated = await Post.findById(createdPost._id)
        .populate("uploader", "name course year avatar")
        .lean();

      return res.status(201).json({
        post: formatPost(populated, req.user),
      });
    } catch (error) {
      if (stored) {
        await deleteStoredFile({
          ...stored,
          mimeType: req.file?.mimetype || "",
        });
      }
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
      req.user &&
        post.uploader?._id &&
        String(post.uploader._id) === String(req.user._id)
    );
    const isAdmin = req.user?.role === "admin";
    if ((post.isArchived || post.isHidden) && !isOwner && !isAdmin) {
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

    const title = asTrimmedString(req.body.title);
    const subject = asTrimmedString(req.body.subject);
    const type = asTrimmedString(req.body.type);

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
      cloudinaryResourceType: post.cloudinaryResourceType || "",
      mimeType: post.mimeType,
    };

    await Promise.all([
      post.deleteOne(),
      Comment.deleteMany({ post: post._id }),
      Report.deleteMany({ post: post._id }),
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
      "isArchived isHidden likes"
    );
    if (!existing || existing.isArchived || existing.isHidden) {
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
    if (!post || post.isArchived || post.isHidden) {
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

router.post("/:id/report", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = await Post.findById(req.params.id);
    if (!post || post.isArchived) {
      return res.status(404).json({ message: "Post not found." });
    }

    if (post.uploader.equals(req.user._id)) {
      return res
        .status(400)
        .json({ message: "You cannot report your own post." });
    }

    const reason = String(req.body.reason || "").trim();
    const note = String(req.body.note || "").trim();

    if (!REPORT_REASONS.includes(reason)) {
      return res.status(400).json({
        message: "Please select a valid report reason.",
      });
    }

    if (note.length > 200) {
      return res
        .status(400)
        .json({ message: "Report note cannot exceed 200 characters." });
    }

    const existing = await Report.findOne({
      targetType: "post",
      post: post._id,
      reporter: req.user._id,
    });
    if (existing) {
      return res.status(409).json({
        message: "You already reported this",
      });
    }

    const created = await Report.create({
      targetType: "post",
      post: post._id,
      reporter: req.user._id,
      reason,
      note,
      status: "pending",
    });

    const pendingReports = await Report.countDocuments({
      targetType: "post",
      post: post._id,
      status: "pending",
    });

    if (pendingReports >= AUTO_HIDE_REPORT_THRESHOLD && !post.isHidden) {
      post.isHidden = true;
      post.hiddenReason = "Auto-hidden after receiving 5 pending reports";
      await post.save();
    }

    return res.status(201).json({
      message: "Report submitted. Thank you for keeping CampusNotes safe.",
      reportId: created._id,
      autoHidden: Boolean(post.isHidden),
      pendingReports,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "You already reported this" });
    }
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
      .select("isArchived isHidden uploader")
      .lean();
    if (!post) {
      return res.status(404).json({ message: "Post not found." });
    }

    const isOwner = Boolean(
      req.user && String(post.uploader) === String(req.user._id)
    );
    const isAdmin = req.user?.role === "admin";
    if ((post.isArchived || post.isHidden) && !isOwner && !isAdmin) {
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
    if (!post || post.isArchived || post.isHidden) {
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
      console.error(
        `Remote file fetch failed (${remoteResponse.status}) for ${post._id}`
      );
      return res.status(502).json({ message: "Unable to download remote file." });
    }

    const arrayBuffer = await remoteResponse.arrayBuffer();
    const fallbackName = String(post.fileName || "campusnotes-file").replace(
      /["\\;\r\n]/g,
      "_"
    );
    res.setHeader(
      "Access-Control-Expose-Headers",
      "Content-Disposition, Content-Length"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(
        post.fileName || fallbackName
      )}`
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
