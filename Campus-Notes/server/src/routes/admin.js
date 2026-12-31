import express from "express";
import mongoose from "mongoose";
import { isCloudinaryConfigured, getCloudinaryUsage } from "../config/cloudinary.js";
import { deleteStoryMediaAsset, deleteStoryWithMedia } from "../jobs/storyCleanup.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { AdminLog } from "../models/AdminLog.js";
import { Comment } from "../models/Comment.js";
import { Post } from "../models/Post.js";
import { Report } from "../models/Report.js";
import { Story } from "../models/Story.js";
import { StoryMediaCleanup } from "../models/StoryMediaCleanup.js";
import { StoryReply } from "../models/StoryReply.js";
import { User } from "../models/User.js";
import { formatAdminUser, formatPost } from "../utils/formatters.js";
import { ensureDbReady } from "../utils/http.js";
import { deleteStoredFile } from "../utils/storage.js";
import { formatStory } from "./stories.js";

const router = express.Router();

router.use(requireAuth, requireAdmin);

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

async function runInOptionalTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let txResult;
    await session.withTransaction(async () => {
      txResult = await work(session);
    });
    return txResult;
  } catch (error) {
    const isTxUnsupported =
      error?.code === 20 ||
      error?.codeName === "IllegalOperation" ||
      /Transaction numbers are only allowed on a replica set/i.test(
        error?.message || ""
      );
    if (!isTxUnsupported) {
      throw error;
    }
    console.warn(
      "MongoDB transactions unavailable; falling back to idempotent sequential execution."
    );
    return work(null);
  } finally {
    await session.endSession();
  }
}

router.get("/stats", async (_req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const now = new Date();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      totalPosts,
      totalComments,
      pendingReports,
      postsLast7Days,
      activeStories,
      totalAvatars,
      cloudinaryUsage,
    ] = await Promise.all([
      User.countDocuments(),
      Post.countDocuments(),
      Comment.countDocuments(),
      Report.countDocuments({ status: "pending" }),
      Post.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
      Story.countDocuments({ isHidden: { $ne: true }, expiresAt: { $gt: now } }),
      User.countDocuments({ avatar: { $exists: true, $ne: "" } }),
      getCloudinaryUsage(),
    ]);

    let databaseUsage = null;
    try {
      const dbStats = await mongoose.connection.db.stats();
      const usedBytes =
        Number(dbStats?.totalSize) > 0
          ? Number(dbStats.totalSize)
          : (Number(dbStats?.storageSize) || 0) +
              (Number(dbStats?.indexSize) || 0) ||
            Number(dbStats?.dataSize) ||
            0;
      const limitBytes = 512 * 1024 * 1024;
      if (dbStats?.ok && Number.isFinite(usedBytes)) {
        databaseUsage = {
          usedBytes,
          limitBytes,
          usedPercent: Math.min(
            100,
            Math.round((usedBytes / limitBytes) * 1000) / 10
          ),
        };
      }
    } catch (dbErr) {
      console.error("Failed to fetch MongoDB dbStats:", dbErr.message);
    }

    const totalFiles = totalPosts + totalAvatars;

    return res.status(200).json({
      totalUsers,
      totalPosts,
      totalComments,
      pendingReports,
      postsLast7Days,
      activeStories,
      totalFiles,
      storage: {
        totalUsers,
        totalPosts,
        totalFiles,
        database: databaseUsage,
        cloudinary: cloudinaryUsage,
      },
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
      .populate({
        path: "storyReply",
        populate: {
          path: "from",
          select: "name course year avatar role isBanned",
        },
      })
      .lean();

    const postGroupMap = new Map();
    const commentReports = [];
    const storyReplyReports = [];

    for (const rep of pendingReports) {
      if (rep.targetType === "story_reply" && rep.storyReply) {
        storyReplyReports.push({
          id: rep._id,
          targetType: "story_reply",
          reason: rep.reason,
          note: rep.note || "",
          createdAt: rep.createdAt,
          reporter: {
            id: rep.reporter?._id || null,
            name: rep.reporter?.name || "Unknown Student",
          },
          reply: {
            id: rep.storyReply._id,
            text: rep.storyReply.text,
            storyId: rep.storyReply.story,
            from: {
              id: rep.storyReply.from?._id || null,
              name: rep.storyReply.from?.name || "Unknown Student",
              isBanned: Boolean(rep.storyReply.from?.isBanned),
              role: rep.storyReply.from?.role || "student",
            },
          },
        });
        continue;
      }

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
      storyReplyReports,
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
      report.targetType === "story_reply"
        ? {
            targetType: "story_reply",
            storyReply: report.storyReply,
            status: "pending",
          }
        : report.targetType === "comment"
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
      } else if (report.targetType === "story_reply" && report.storyReply) {
        await StoryReply.deleteOne({ _id: report.storyReply });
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
      } else if (report.targetType === "story_reply" && report.storyReply) {
        const reply = await StoryReply.findById(report.storyReply);
        if (reply) {
          targetUserId = reply.from;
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

router.get("/stories", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const now = new Date();
    const stories = await Story.find({
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("user", "name course year avatar role isBanned")
      .lean();

    const validStories = stories.filter((story) => Boolean(story.user));
    const storyIds = validStories.map((story) => story._id);

    const pendingReports =
      storyIds.length > 0
        ? await Report.find({
            targetType: "story",
            story: { $in: storyIds },
            status: "pending",
          })
            .sort({ createdAt: -1 })
            .populate("reporter", "name course year")
            .lean()
        : [];

    const reportMap = new Map();
    for (const rep of pendingReports) {
      const sid = String(rep.story);
      if (!reportMap.has(sid)) {
        reportMap.set(sid, { count: 0, reasonCounts: {}, reports: [] });
      }
      const entry = reportMap.get(sid);
      entry.count += 1;
      entry.reasonCounts[rep.reason] =
        (entry.reasonCounts[rep.reason] || 0) + 1;
      entry.reports.push({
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

    const formatted = validStories.map((story) => {
      const item = formatStory(story, req.user._id, { includeAdmin: true });
      item.user.isBanned = Boolean(story.user?.isBanned);
      item.user.role = story.user?.role || "student";
      const repInfo = reportMap.get(String(story._id));
      item.pendingReports = repInfo ? repInfo.count : 0;
      item.reportCount = item.pendingReports;
      item.reasonCounts = repInfo ? repInfo.reasonCounts : {};
      item.reports = repInfo ? repInfo.reports.slice(0, 5) : [];
      return item;
    });

    return res.status(200).json({ stories: formatted });
  } catch (error) {
    return next(error);
  }
});

router.patch("/stories/:id/hide", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid story ID." });
    }

    const story = await Story.findById(req.params.id);
    if (!story) {
      return res.status(404).json({ message: "Story not found." });
    }

    const nextHidden =
      typeof req.body.isHidden === "boolean"
        ? req.body.isHidden
        : !story.isHidden;

    story.isHidden = nextHidden;
    story.hiddenReason = nextHidden ? "Hidden by admin" : "";
    if (!nextHidden) {
      story.reportCount = 0;
    }
    await story.save();

    if (nextHidden) {
      await Report.updateMany(
        { targetType: "story", story: story._id, status: "pending" },
        { $set: { status: "resolved" } }
      );
    } else {
      await Report.updateMany(
        { targetType: "story", story: story._id, status: "pending" },
        { $set: { status: "dismissed" } }
      );
    }

    const populated = await Story.findById(story._id)
      .populate("user", "name course year avatar role isBanned")
      .lean();

    const formatted = formatStory(populated, req.user._id, {
      includeAdmin: true,
    });
    formatted.user.isBanned = Boolean(populated.user?.isBanned);
    formatted.user.role = populated.user?.role || "student";
    formatted.pendingReports = 0;
    formatted.reportCount = 0;
    formatted.reasonCounts = {};
    formatted.reports = [];

    return res.status(200).json({ story: formatted });
  } catch (error) {
    return next(error);
  }
});

router.delete("/stories/:id", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid story ID." });
    }

    const story = await Story.findById(req.params.id);
    if (!story) {
      return res.status(404).json({ message: "Story not found." });
    }

    await deleteStoryWithMedia(story);
    return res.status(200).json({
      message: "Story deleted by admin.",
      id: story._id,
    });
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

    const [users, postCounts, commentCounts] = await Promise.all([
      User.find(filter)
        .select("-password")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Post.aggregate([
        { $group: { _id: "$uploader", count: { $sum: 1 } } },
      ]),
      Comment.aggregate([
        { $group: { _id: "$author", count: { $sum: 1 } } },
      ]),
    ]);

    const postCountMap = new Map(
      postCounts.map((row) => [String(row._id), row.count])
    );
    const commentCountMap = new Map(
      commentCounts.map((row) => [String(row._id), row.count])
    );

    return res.status(200).json({
      users: users.map((u) =>
        formatAdminUser(
          u,
          postCountMap.get(String(u._id)) || 0,
          commentCountMap.get(String(u._id)) || 0
        )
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

    const target = await User.findById(req.params.id).select("-password");
    if (!target) {
      return res.status(404).json({ message: "User not found." });
    }

    target.isBanned =
      typeof req.body.isBanned === "boolean"
        ? req.body.isBanned
        : !target.isBanned;
    await target.save();

    const [postCount, commentCount] = await Promise.all([
      Post.countDocuments({ uploader: target._id }),
      Comment.countDocuments({ author: target._id }),
    ]);
    return res.status(200).json({
      user: formatAdminUser(target, postCount, commentCount),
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

    const target = await User.findById(req.params.id).select("-password");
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

    const [postCount, commentCount] = await Promise.all([
      Post.countDocuments({ uploader: target._id }),
      Comment.countDocuments({ author: target._id }),
    ]);
    return res.status(200).json({
      user: formatAdminUser(target, postCount, commentCount),
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/users/:id", async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }

    if (String(req.params.id) === String(req.user._id)) {
      return res.status(403).json({
        message: "You cannot delete your own admin account.",
      });
    }

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) {
      return res.status(404).json({ message: "User not found." });
    }

    if (targetUser.role === "admin") {
      return res.status(403).json({
        message: "Demote this admin before deleting their account.",
      });
    }

    const [userPosts, userStories] = await Promise.all([
      Post.find({ uploader: targetUser._id }).lean(),
      Story.find({ user: targetUser._id }).lean(),
    ]);
    const userPostIds = userPosts.map((post) => post._id);
    const userPostIdSet = new Set(userPostIds.map((id) => String(id)));
    const userStoryIds = userStories.map((story) => story._id);

    const [userComments, commentsOnUserPosts] = await Promise.all([
      Comment.find({ author: targetUser._id }).select("_id post").lean(),
      userPostIds.length > 0
        ? Comment.find({ post: { $in: userPostIds } }).select("_id").lean()
        : [],
    ]);

    const otherPostCommentCounts = new Map();
    for (const comment of userComments) {
      const pid = String(comment.post);
      if (userPostIdSet.has(pid)) continue;
      otherPostCommentCounts.set(
        pid,
        (otherPostCommentCounts.get(pid) || 0) + 1
      );
    }

    const deletedCommentIdMap = new Map();
    for (const c of [...userComments, ...commentsOnUserPosts]) {
      deletedCommentIdMap.set(String(c._id), c._id);
    }
    const allDeletedCommentIds = Array.from(deletedCommentIdMap.values());

    const otherSavedPostIds = (
      Array.isArray(targetUser.savedPosts) ? targetUser.savedPosts : []
    ).filter((pid) => !userPostIdSet.has(String(pid)));

    const fileMetasToDelete = userPosts.map((post) => ({
      storage: post.storage,
      fileUrl: post.fileUrl,
      cloudinaryPublicId: post.cloudinaryPublicId,
      cloudinaryResourceType: post.cloudinaryResourceType || "",
      mimeType: post.mimeType,
    }));

    if (targetUser.avatar) {
      fileMetasToDelete.push({
        storage:
          targetUser.avatarStorage ||
          (targetUser.avatar.startsWith("/uploads/")
            ? "local"
            : isCloudinaryConfigured()
              ? "cloudinary"
              : ""),
        fileUrl: targetUser.avatar,
        cloudinaryPublicId: targetUser.avatarPublicId || "",
        cloudinaryResourceType: targetUser.avatarResourceType || "image",
        mimeType: "image/jpeg",
      });
    }

    // Remove stored files (Cloudinary via public_id/resource_type or local) first in step (a);
    // deletion is safe to re-run and failures are logged on the server only.
    const fileResults = await Promise.allSettled(
      fileMetasToDelete.map((meta) => deleteStoredFile(meta))
    );
    for (const resItem of fileResults) {
      if (resItem.status === "rejected") {
        console.error("[Admin Delete User File]", resItem.reason);
      }
    }

    await runInOptionalTransaction(async (session) => {
      const opts = session ? { session } : {};

      // a) Remove all of the user's posts and clear references from others' saved lists
      if (userPostIds.length > 0) {
        await Post.deleteMany({ uploader: targetUser._id }, opts);
        await User.updateMany(
          { savedPosts: { $in: userPostIds } },
          { $pull: { savedPosts: { $in: userPostIds } } },
          opts
        );
      }

      // b) Remove the user's comments and all comments on their posts; decrement counts on remaining posts
      const commentFilterOr = [{ author: targetUser._id }];
      if (userPostIds.length > 0) {
        commentFilterOr.push({ post: { $in: userPostIds } });
      }
      await Comment.deleteMany({ $or: commentFilterOr }, opts);

      for (const [postIdStr, decrementBy] of otherPostCommentCounts.entries()) {
        await Post.updateOne(
          { _id: postIdStr },
          { $inc: { commentsCount: -decrementBy } },
          opts
        );
        await Post.updateOne(
          { _id: postIdStr, commentsCount: { $lt: 0 } },
          { $set: { commentsCount: 0 } },
          opts
        );
      }

      // c) Remove likes and saved post counts on remaining posts
      await Post.updateMany(
        { likes: targetUser._id },
        { $pull: { likes: targetUser._id }, $inc: { likesCount: -1 } },
        opts
      );
      await Post.updateMany(
        { likesCount: { $lt: 0 } },
        { $set: { likesCount: 0 } },
        opts
      );

      if (otherSavedPostIds.length > 0) {
        await Post.updateMany(
          { _id: { $in: otherSavedPostIds } },
          { $inc: { savesCount: -1 } },
          opts
        );
        await Post.updateMany(
          { _id: { $in: otherSavedPostIds }, savesCount: { $lt: 0 } },
          { $set: { savesCount: 0 } },
          opts
        );
      }

      // d) Remove reports made by the user or targeting the user's posts/comments/stories/replies
      const replyFilterOr = [{ from: targetUser._id }, { to: targetUser._id }];
      if (userStoryIds.length > 0) {
        replyFilterOr.push({ story: { $in: userStoryIds } });
      }
      const deletedReplies = await StoryReply.find({ $or: replyFilterOr })
        .select("_id")
        .lean();
      const deletedReplyIds = deletedReplies.map((r) => r._id);

      const reportOr = [{ reporter: targetUser._id }];
      if (userPostIds.length > 0) {
        reportOr.push({ post: { $in: userPostIds } });
      }
      if (allDeletedCommentIds.length > 0) {
        reportOr.push({ comment: { $in: allDeletedCommentIds } });
      }
      if (userStoryIds.length > 0) {
        reportOr.push({ story: { $in: userStoryIds } });
      }
      if (deletedReplyIds.length > 0) {
        reportOr.push({ storyReply: { $in: deletedReplyIds } });
      }
      await Report.deleteMany({ $or: reportOr }, opts);

      // d2) Remove user's stories, replies, and strip user from other stories' viewers/likes
      if (deletedReplyIds.length > 0) {
        await StoryReply.deleteMany({ _id: { $in: deletedReplyIds } }, opts);
      }
      if (userStoryIds.length > 0) {
        await Story.deleteMany({ user: targetUser._id }, opts);
      }
      await Story.updateMany(
        { "viewers.user": targetUser._id },
        { $pull: { viewers: { user: targetUser._id } } },
        opts
      );
      await Story.updateMany(
        { "likes.user": targetUser._id },
        { $pull: { likes: { user: targetUser._id } } },
        opts
      );
      await Story.updateMany(
        { likes: { $type: "array" } },
        [{ $set: { likeCount: { $size: "$likes" } } }],
        opts
      );

      // e) Delete the user document and record an AdminLog audit entry
      await User.deleteOne({ _id: targetUser._id }, opts);
      await AdminLog.create(
        [
          {
            adminId: req.user._id,
            action: "delete_user",
            deletedUserId: targetUser._id,
            deletedUserName: targetUser.name,
            deletedUserEmail: targetUser.email,
            timestamp: new Date(),
          },
        ],
        opts
      );
    });

    if (userStories.length > 0) {
      const storyMediaResults = await Promise.allSettled(
        userStories
          .filter(
            (story) =>
              story.type === "image" &&
              story.storage &&
              (story.publicId || story.mediaUrl)
          )
          .map(async (story) => {
            const mediaRes = await deleteStoryMediaAsset({
              storage: story.storage,
              publicId: story.publicId,
              resourceType: story.resourceType || "image",
              fileUrl: story.mediaUrl,
            });
            if (mediaRes.ok) {
              await StoryMediaCleanup.deleteOne({ storyId: story._id });
            } else {
              await StoryMediaCleanup.findOneAndUpdate(
                { storyId: story._id },
                {
                  $set: {
                    storage: story.storage,
                    publicId: story.publicId,
                    resourceType: story.resourceType || "image",
                    fileUrl: story.mediaUrl,
                    expiresAt: new Date(0),
                    lastError: mediaRes.error || "Unknown error",
                  },
                  $inc: { attempts: 1 },
                },
                { upsert: true }
              );
            }
          })
      );
      for (const resItem of storyMediaResults) {
        if (resItem.status === "rejected") {
          console.error("[Admin Delete User Story Media]", resItem.reason);
        }
      }
    }

    return res.status(200).json({
      message: `${targetUser.name} has been deleted.`,
      id: targetUser._id,
    });
  } catch (error) {
    console.error("[Admin Delete User Error]", error);
    return next(error);
  }
});

export default router;
