import express from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth.js";
import { Comment } from "../models/Comment.js";
import { Post } from "../models/Post.js";
import { Report, REPORT_REASONS } from "../models/Report.js";

const router = express.Router();

function ensureDbReady(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({ message: "Database is currently unavailable." });
    return false;
  }
  return true;
}

router.post("/:id/report", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid comment ID." });
    }

    const comment = await Comment.findById(req.params.id);
    if (!comment) {
      return res.status(404).json({ message: "Comment not found." });
    }

    if (comment.author.equals(req.user._id)) {
      return res
        .status(400)
        .json({ message: "You cannot report your own comment." });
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
      targetType: "comment",
      comment: comment._id,
      reporter: req.user._id,
    });
    if (existing) {
      return res.status(409).json({
        message: "You already reported this",
      });
    }

    const created = await Report.create({
      targetType: "comment",
      comment: comment._id,
      post: comment.post,
      reporter: req.user._id,
      reason,
      note,
      status: "pending",
    });

    return res.status(201).json({
      message: "Comment reported. Thank you for helping keep CampusNotes safe.",
      reportId: created._id,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "You already reported this" });
    }
    return next(error);
  }
});

router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid comment ID." });
    }

    const comment = await Comment.findById(req.params.id);
    if (!comment) {
      return res.status(404).json({ message: "Comment not found." });
    }

    const post = await Post.findById(comment.post);
    const isCommentAuthor = comment.author.equals(req.user._id);
    const isPostOwner = Boolean(post && post.uploader.equals(req.user._id));

    if (!isCommentAuthor && !isPostOwner) {
      return res.status(403).json({
        message: "You are not allowed to delete this comment.",
      });
    }

    await Promise.all([
      comment.deleteOne(),
      Report.deleteMany({ comment: comment._id }),
    ]);

    let commentsCount = 0;
    if (post) {
      commentsCount = await Comment.countDocuments({ post: post._id });
      post.commentsCount = commentsCount;
      await post.save();
    }

    return res.status(200).json({
      message: "Comment deleted.",
      id: comment._id,
      postId: comment.post,
      commentsCount,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
