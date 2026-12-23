import express from "express";
import mongoose from "mongoose";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { Comment } from "../models/Comment.js";
import { Post } from "../models/Post.js";
import { Report } from "../models/Report.js";
import { User } from "../models/User.js";
import { formatAdminUser, formatPost } from "../utils/formatters.js";
import { deleteStoredFile } from "../utils/storage.js";

const router = express.Router();

router.use(requireAuth, requireAdmin);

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

async function deletePostAndRelated(post) {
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
    Report.updateMany(
      { post: post._id, status: "pending" },
      { $set: { status: "resolved" } }
    ),
    User.updateMany(
      { savedPosts: post._id },
      { $pull: { savedPosts: post._id } }
    ),
  ]);

  await deleteStoredFile(fileMeta);
}

router.get("/stats", async (_req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      totalPosts,
      totalComments,
      pendingReports,
      postsLast7Days,
    ] = await Promise.all([
      User.countDocuments(),
      Post.countDocuments(),
      Comment.countDocuments(),
      Report.countDocuments({ status: "pending" }),
      Post.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
    ]);

    return res.status(200).json({
      totalUsers,
      totalPosts,
      totalComments,
      pendingReports,
      postsLast7Days,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/reports", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const pendingReports = await Report.find({ status: "pending" })
      .sort({ createdAt: -1 })
      .populate("reporter", "name course year")
      .populate({
        path: "post",
        populate: {
          path: "uploader",
          select: "name course year avatar role isBanned",
        },
      })
      .populate({
        path: "comment",
        populate: {
          path: "author",
          select: "name course year avatar role isBanned",
        },
      })
      .lean();

    const postGroupMap = new Map();
    const commentReports = [];

    for (const rep of pendingReports) {
      if (rep.targetType === "comment" && rep.comment) {
        commentReports.push({
          id: rep._id,
          targetType: "comment",
          reason: rep.reason,
          note: rep.note || "",
          createdAt: rep.createdAt,
          reporter: {
            id: rep.reporter?._id || null,
            name: rep.reporter?.name || "Unknown Student",
          },
          comment: {
            id: rep.comment._id,
            text: rep.comment.text,
            postId: rep.comment.post,
            author: {
              id: rep.comment.author?._id || null,
              name: rep.comment.author?.name || "Unknown Student",
              isBanned: Boolean(rep.comment.author?.isBanned),
              role: rep.comment.author?.role || "student",
            },
          },
          postTitle: rep.post?.title || "Post",
        });
        continue;
      }

      if (rep.targetType === "post" && rep.post) {
        const pid = String(rep.post._id);
        if (!postGroupMap.has(pid)) {
          const formatted = formatPost(rep.post, req.user);
          formatted.uploader.isBanned = Boolean(rep.post.uploader?.isBanned);
          formatted.uploader.role = rep.post.uploader?.role || "student";
          postGroupMap.set(pid, {
            id: rep._id,
            targetType: "post",
            post: formatted,
            reportCount: 0,
            reasonCounts: {},
            reports: [],
            latestReportAt: rep.createdAt,
          });
        }

        const group = postGroupMap.get(pid);
        group.reportCount += 1;
        group.reasonCounts[rep.reason] =
          (group.reasonCounts[rep.reason] || 0) + 1;
        group.reports.push({
          id: rep._id,
          reason: rep.reason,
          note: rep.note || "",
          reporter: {
            id: rep.reporter?._id || null,
            name: rep.reporter?.name || "Unknown Student",
          },
          createdAt: rep.createdAt,
        });
      }
    }

    const postGroups = Array.from(postGroupMap.values()).sort(
      (a, b) => b.reportCount - a.reportCount
    );

    return res.status(200).json({
      reports: postGroups,
      commentReports,
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/reports/:id", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid report ID." });
    }

    const report = await Report.findById(req.params.id);
    if (!report) {
      return res.status(404).json({ message: "Report not found." });
    }

    const action = String(
      req.body.action ||
        (req.body.status === "dismissed" ? "dismiss" : req.body.status === "resolved" ? "resolve" : "")
    )
      .trim()
      .toLowerCase();

    if (!["dismiss", "resolve", "hide", "delete", "ban_uploader"].includes(action)) {
      return res.status(400).json({
        message:
          "Invalid action. Use 'dismiss', 'resolve', 'hide', 'delete', or 'ban_uploader'.",
      });
    }

    const targetFilter =
      report.targetType === "comment"
        ? { targetType: "comment", comment: report.comment, status: "pending" }
        : { targetType: "post", post: report.post, status: "pending" };

    if (action === "dismiss") {
      await Report.updateMany(targetFilter, { $set: { status: "dismissed" } });
      if (report.targetType === "post" && report.post) {
        await Post.findByIdAndUpdate(report.post, {
          $set: { isHidden: false, hiddenReason: "" },
        });
      }
      return res.status(200).json({ message: "Reports dismissed." });
    }

    if (action === "resolve") {
      await Report.updateMany(targetFilter, { $set: { status: "resolved" } });
      return res.status(200).json({ message: "Reports marked resolved." });
    }

    if (action === "hide") {
      if (report.targetType === "post" && report.post) {
        await Post.findByIdAndUpdate(report.post, {
          $set: { isHidden: true, hiddenReason: "Hidden by admin" },
        });
      }
      await Report.updateMany(targetFilter, { $set: { status: "resolved" } });
      return res.status(200).json({ message: "Post hidden and reports resolved." });
    }

    if (action === "delete") {
      if (report.targetType === "post" && report.post) {
        const post = await Post.findById(report.post);
        if (post) {
          await deletePostAndRelated(post);
        }
      } else if (report.targetType === "comment" && report.comment) {
        const comment = await Comment.findById(report.comment);
        if (comment) {
          await comment.deleteOne();
          const post = await Post.findById(comment.post);
          if (post) {
            post.commentsCount = await Comment.countDocuments({ post: post._id });
            await post.save();
          }
        }
      }
      await Report.updateMany(targetFilter, { $set: { status: "resolved" } });
      return res.status(200).json({ message: "Content deleted and reports resolved." });
    }

    if (action === "ban_uploader") {
      let targetUserId = null;
      if (report.targetType === "post" && report.post) {
        const post = await Post.findById(report.post);
        if (post) {
          targetUserId = post.uploader;
          post.isHidden = true;
          post.hiddenReason = "Hidden after uploader was suspended";
          await post.save();
        }
      } else if (report.targetType === "comment" && report.comment) {
        const comment = await Comment.findById(report.comment);
        if (comment) {
          targetUserId = comment.author;
        }
      }

      if (targetUserId) {
        if (String(targetUserId) === String(req.user._id)) {
          return res.status(400).json({ message: "You cannot ban yourself." });
        }
        await User.findByIdAndUpdate(targetUserId, { $set: { isBanned: true } });
      }

      await Report.updateMany(targetFilter, { $set: { status: "resolved" } });
      return res
        .status(200)
        .json({ message: "Uploader suspended and reports resolved." });
    }

    return res.status(400).json({ message: "Unsupported report action." });
  } catch (error) {
    return next(error);
  }
});

router.get("/posts", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const search = String(req.query.search || "").trim();
    const filter = {};
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [
        { title: rx },
        { subject: rx },
        { course: rx },
        { tags: rx },
      ];
    }

    const posts = await Post.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("uploader", "name course year avatar role isBanned")
      .lean();

    const formatted = posts.map((post) => {
      const item = formatPost(post, req.user);
      item.uploader.isBanned = Boolean(post.uploader?.isBanned);
      item.uploader.role = post.uploader?.role || "student";
      return item;
    });

    return res.status(200).json({ posts: formatted });
  } catch (error) {
    return next(error);
  }
});

router.patch("/posts/:id/hide", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = await Post.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ message: "Post not found." });
    }

    const nextHidden =
      typeof req.body.isHidden === "boolean" ? req.body.isHidden : !post.isHidden;

    post.isHidden = nextHidden;
    post.hiddenReason = nextHidden ? "Hidden by admin" : "";
    await post.save();

    if (nextHidden) {
      await Report.updateMany(
        { targetType: "post", post: post._id, status: "pending" },
        { $set: { status: "resolved" } }
      );
    } else {
      await Report.updateMany(
        { targetType: "post", post: post._id, status: "pending" },
        { $set: { status: "dismissed" } }
      );
    }

    const populated = await Post.findById(post._id)
      .populate("uploader", "name course year avatar role isBanned")
      .lean();

    const formatted = formatPost(populated, req.user);
    formatted.uploader.isBanned = Boolean(populated.uploader?.isBanned);
    formatted.uploader.role = populated.uploader?.role || "student";

    return res.status(200).json({ post: formatted });
  } catch (error) {
    return next(error);
  }
});

router.delete("/posts/:id", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = await Post.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ message: "Post not found." });
    }

    await deletePostAndRelated(post);
    return res.status(200).json({
      message: "Post deleted by admin.",
      id: post._id,
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/comments/:id", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid comment ID." });
    }

    const comment = await Comment.findById(req.params.id);
    if (!comment) {
      return res.status(404).json({ message: "Comment not found." });
    }

    await Promise.all([
      comment.deleteOne(),
      Report.updateMany(
        { targetType: "comment", comment: comment._id, status: "pending" },
        { $set: { status: "resolved" } }
      ),
    ]);

    const post = await Post.findById(comment.post);
    if (post) {
      post.commentsCount = await Comment.countDocuments({ post: post._id });
      await post.save();
    }

    return res.status(200).json({
      message: "Comment deleted by admin.",
      id: comment._id,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/users", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const search = String(req.query.search || "").trim();
    const filter = {};
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: rx }, { email: rx }, { course: rx }];
    }

    const [users, postCounts] = await Promise.all([
      User.find(filter)
        .select("-password -email")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Post.aggregate([
        { $group: { _id: "$uploader", count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(
      postCounts.map((row) => [String(row._id), row.count])
    );

    return res.status(200).json({
      users: users.map((u) =>
        formatAdminUser(u, countMap.get(String(u._id)) || 0)
      ),
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/users/:id/ban", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }

    if (String(req.params.id) === String(req.user._id)) {
      return res.status(400).json({ message: "You cannot ban yourself." });
    }

    const target = await User.findById(req.params.id).select("-password -email");
    if (!target) {
      return res.status(404).json({ message: "User not found." });
    }

    target.isBanned =
      typeof req.body.isBanned === "boolean"
        ? req.body.isBanned
        : !target.isBanned;
    await target.save();

    const postCount = await Post.countDocuments({ uploader: target._id });
    return res.status(200).json({
      user: formatAdminUser(target, postCount),
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/users/:id/role", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }

    if (String(req.params.id) === String(req.user._id)) {
      return res
        .status(400)
        .json({ message: "You cannot change your own admin role." });
    }

    const target = await User.findById(req.params.id).select("-password -email");
    if (!target) {
      return res.status(404).json({ message: "User not found." });
    }

    const requestedRole = req.body.role;
    if (requestedRole !== undefined) {
      if (requestedRole !== "student" && requestedRole !== "admin") {
        return res
          .status(400)
          .json({ message: "Role must be 'student' or 'admin'." });
      }
      target.role = requestedRole;
    } else {
      target.role = target.role === "admin" ? "student" : "admin";
    }

    await target.save();

    const postCount = await Post.countDocuments({ uploader: target._id });
    return res.status(200).json({
      user: formatAdminUser(target, postCount),
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
