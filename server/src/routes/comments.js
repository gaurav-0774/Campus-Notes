import express from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth.js";
import { Comment } from "../models/Comment.js";
import { Post } from "../models/Post.js";

const router = express.Router();

function ensureDbReady(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({ message: "Database is currently unavailable." });
    return false;
  }
  return true;
}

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

    await comment.deleteOne();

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
