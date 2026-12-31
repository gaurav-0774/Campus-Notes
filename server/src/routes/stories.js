import express from "express";
import mongoose from "mongoose";
import {
  deleteStoryMediaAsset,
  deleteStoryWithMedia,
  ensureMediaCleanupRecord,
} from "../jobs/storyCleanup.js";
import { requireAuth } from "../middleware/auth.js";
import {
  storyCreateLimiter,
  storyReplyLimiter,
} from "../middleware/security.js";
import {
  storyImageUploadMiddleware,
  verifyStoryImageMime,
} from "../middleware/upload.js";
import { Report, REPORT_REASONS } from "../models/Report.js";
import {
  getStoryExpiresAt,
  Story,
  STORY_BG_IDS,
  STORY_TAG_LABELS,
  STORY_TYPES,
} from "../models/Story.js";
import { StoryReply } from "../models/StoryReply.js";
import { asTrimmedString } from "../utils/formatters.js";
import { ensureDbReady } from "../utils/http.js";
import { saveUploadedFile } from "../utils/storage.js";

const router = express.Router();

const MAX_ACTIVE_STORIES_PER_DAY = 5;
const AUTO_HIDE_REPORT_THRESHOLD = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseStoryTag(body = {}) {
  let rawSubject = "";
  let rawLabel = "";

  if (body.tag && typeof body.tag === "object" && !Array.isArray(body.tag)) {
    rawSubject = asTrimmedString(body.tag.subject);
    rawLabel = asTrimmedString(body.tag.label);
  } else if (typeof body.tag === "string" && body.tag.trim()) {
    try {
      const parsed = JSON.parse(body.tag);
      if (parsed && typeof parsed === "object") {
        rawSubject = asTrimmedString(parsed.subject);
        rawLabel = asTrimmedString(parsed.label);
      }
    } catch {
      rawSubject = asTrimmedString(body.tag);
    }
  }

  if (body.tagSubject !== undefined) {
    rawSubject = asTrimmedString(body.tagSubject);
  }
  if (body.tagLabel !== undefined) {
    rawLabel = asTrimmedString(body.tagLabel);
  }

  if (rawSubject.length > 60) {
    return { error: "Subject tag cannot exceed 60 characters." };
  }
  if (!STORY_TAG_LABELS.includes(rawLabel)) {
    return { error: "Tag label must be Exam Alert, Notes, or Notice." };
  }

  return {
    tag: {
      subject: rawSubject,
      label: rawLabel,
    },
  };
}

export function formatStory(
  storyDoc,
  currentUserId,
  {
    includeAdmin = false,
    repliesCount = 0,
    unreadRepliesCount = 0,
  } = {}
) {
  const owner = storyDoc.user || {};
  const ownerId = owner._id || owner.id || storyDoc.user;
  const isOwn = Boolean(
    currentUserId && ownerId && String(ownerId) === String(currentUserId)
  );
  const viewers = Array.isArray(storyDoc.viewers) ? storyDoc.viewers : [];
  const likes = Array.isArray(storyDoc.likes) ? storyDoc.likes : [];
  const seen = isOwn
    ? true
    : Boolean(
        currentUserId &&
          viewers.some((entry) => {
            const vId = entry?.user?._id || entry?.user;
            return vId && String(vId) === String(currentUserId);
          })
      );
  const liked = Boolean(
    currentUserId &&
      likes.some((entry) => {
        const lId = entry?.user?._id || entry?.user;
        return lId && String(lId) === String(currentUserId);
      })
  );
  const likeCount =
    typeof storyDoc.likeCount === "number" ? storyDoc.likeCount : likes.length;

  const output = {
    id: storyDoc._id,
    user: {
      id: owner._id || owner.id || null,
      name: owner.name || "Unknown Student",
      course: owner.course || "",
      year: owner.year || "",
      avatar: owner.avatar || "",
    },
    type: storyDoc.type,
    mediaUrl: storyDoc.type === "image" ? storyDoc.mediaUrl || "" : "",
    text: storyDoc.type === "text" ? storyDoc.text || "" : "",
    bg: storyDoc.bg || "indigo",
    caption: storyDoc.caption || "",
    tag: {
      subject: storyDoc.tag?.subject || "",
      label: storyDoc.tag?.label || "",
    },
    seen,
    liked,
    likeCount,
    isOwn,
    createdAt: storyDoc.createdAt,
    expiresAt: storyDoc.expiresAt,
  };

  if (isOwn || includeAdmin) {
    output.viewersCount = viewers.length;
    output.isHidden = Boolean(storyDoc.isHidden);
  }
  if (isOwn) {
    output.repliesCount = repliesCount;
    output.unreadRepliesCount = unreadRepliesCount;
  }
  if (includeAdmin) {
    output.reportCount = storyDoc.reportCount ?? 0;
    output.hiddenReason = storyDoc.hiddenReason || "";
  }

  return output;
}

async function findVisibleActiveStory(
  storyId,
  reqUser,
  { allowHiddenForOwner = false, allowHiddenForAdmin = false } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(storyId)) {
    return null;
  }

  const now = new Date();
  const story = await Story.findOne({
    _id: storyId,
    expiresAt: { $gt: now },
  }).populate("user", "isBanned name course year avatar");

  if (!story || !story.user || story.user.isBanned) {
    return null;
  }

  const isOwner = story.user._id.equals(reqUser._id);
  const isAdmin = reqUser.role === "admin";

  if (
    story.isHidden &&
    !(allowHiddenForOwner && isOwner) &&
    !(allowHiddenForAdmin && isAdmin)
  ) {
    return null;
  }

  return { story, isOwner, isAdmin };
}

router.post(
  "/",
  requireAuth,
  storyCreateLimiter,
  storyImageUploadMiddleware.single("image"),
  verifyStoryImageMime,
  async (req, res, next) => {
    let stored = null;
    try {
      if (!ensureDbReady(res)) return;

      const type = asTrimmedString(req.body.type).toLowerCase();
      if (!STORY_TYPES.includes(type)) {
        return res.status(400).json({
          message: "Story type must be either image or text.",
        });
      }

      const caption = asTrimmedString(req.body.caption);
      if (caption.length > 120) {
        return res.status(400).json({
          message: "Caption cannot exceed 120 characters.",
        });
      }

      const { tag, error: tagError } = parseStoryTag(req.body);
      if (tagError) {
        return res.status(400).json({ message: tagError });
      }

      const now = new Date();
      const dayAgo = new Date(now.getTime() - DAY_MS);
      const activeCount = await Story.countDocuments({
        user: req.user._id,
        createdAt: { $gte: dayAgo },
        expiresAt: { $gt: now },
      });

      if (activeCount >= MAX_ACTIVE_STORIES_PER_DAY) {
        return res.status(429).json({
          message:
            "You can post up to 5 active stories per day. Delete one or try again later.",
        });
      }

      const expiresAt = getStoryExpiresAt(now);

      let storyData;
      if (type === "image") {
        if (!req.file) {
          return res.status(400).json({
            message: "Please choose a JPG, PNG, or WEBP image (max 5MB).",
          });
        }

        stored = await saveUploadedFile(req.file, "campusnotes/stories");
        storyData = {
          user: req.user._id,
          type: "image",
          mediaUrl: stored.fileUrl,
          publicId: stored.cloudinaryPublicId || "",
          resourceType: stored.cloudinaryResourceType || "image",
          storage: stored.storage,
          text: "",
          bg: "indigo",
          caption,
          tag,
          createdAt: now,
          expiresAt,
        };
      } else {
        const text = asTrimmedString(req.body.text);
        const bg = asTrimmedString(req.body.bg) || "indigo";

        if (!text) {
          return res.status(400).json({
            message: "Please write some text for your story.",
          });
        }
        if (text.length > 200) {
          return res.status(400).json({
            message: "Story text cannot exceed 200 characters.",
          });
        }
        if (!STORY_BG_IDS.includes(bg)) {
          return res.status(400).json({
            message: "Please choose a valid gradient background.",
          });
        }

        storyData = {
          user: req.user._id,
          type: "text",
          mediaUrl: "",
          publicId: "",
          resourceType: "",
          storage: "",
          text,
          bg,
          caption,
          tag,
          createdAt: now,
          expiresAt,
        };
      }

      const created = await Story.create(storyData);

      if (type === "image" && stored) {
        await ensureMediaCleanupRecord({
          storyId: created._id,
          storage: stored.storage,
          publicId: stored.cloudinaryPublicId || "",
          resourceType: stored.cloudinaryResourceType || "image",
          fileUrl: stored.fileUrl,
          expiresAt: created.expiresAt,
        });
      }

      const populated = await Story.findById(created._id)
        .populate("user", "name course year avatar")
        .lean();

      if (!populated) {
        return res.status(500).json({
          message: "Story was saved but could not be loaded. Please refresh.",
        });
      }

      const formattedStory = formatStory(populated, req.user._id);
      if (!formattedStory?.id) {
        return res.status(500).json({
          message: "Could not format the created story. Please try again.",
        });
      }

      return res.status(201).json({
        story: formattedStory,
      });
    } catch (error) {
      if (stored) {
        const cleanupRes = await deleteStoryMediaAsset({
          storage: stored.storage,
          publicId: stored.cloudinaryPublicId || "",
          resourceType: stored.cloudinaryResourceType || "image",
          fileUrl: stored.fileUrl,
        });
        if (!cleanupRes.ok) {
          console.error("[Story Upload Rollback Failed]", cleanupRes.error);
        }
      }
      if (error.name === "ValidationError") {
        const firstMessage = Object.values(error.errors)[0]?.message;
        return res
          .status(400)
          .json({ message: firstMessage || "Invalid story details." });
      }
      return next(error);
    }
  }
);

router.get("/feed", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const now = new Date();
    const dayAgo = new Date(now.getTime() - DAY_MS);

    const [stories, myActiveCount] = await Promise.all([
      Story.find({
        isHidden: { $ne: true },
        expiresAt: { $gt: now },
      })
        .sort({ createdAt: 1 })
        .populate("user", "name course year avatar isBanned")
        .lean(),
      Story.countDocuments({
        user: req.user._id,
        createdAt: { $gte: dayAgo },
        expiresAt: { $gt: now },
      }),
    ]);

    const ownStoryIds = stories
      .filter(
        (story) =>
          story.user &&
          !story.user.isBanned &&
          String(story.user._id) === String(req.user._id)
      )
      .map((story) => story._id);

    const replyCountMap = new Map();
    const unreadReplyCountMap = new Map();
    let myUnreadRepliesCount = 0;

    if (ownStoryIds.length > 0) {
      const ownReplies = await StoryReply.find({
        story: { $in: ownStoryIds },
        to: req.user._id,
      })
        .select("story from isRead")
        .populate("from", "isBanned")
        .lean();

      for (const reply of ownReplies) {
        if (!reply.from || reply.from.isBanned) continue;
        const sid = String(reply.story);
        replyCountMap.set(sid, (replyCountMap.get(sid) || 0) + 1);
        if (!reply.isRead) {
          unreadReplyCountMap.set(sid, (unreadReplyCountMap.get(sid) || 0) + 1);
          myUnreadRepliesCount += 1;
        }
      }
    }

    const groupMap = new Map();

    for (const story of stories) {
      // Hide stories from deleted or banned accounts immediately.
      if (!story.user || story.user.isBanned) continue;

      const uid = String(story.user._id);
      const sid = String(story._id);
      const formatted = formatStory(story, req.user._id, {
        repliesCount: replyCountMap.get(sid) || 0,
        unreadRepliesCount: unreadReplyCountMap.get(sid) || 0,
      });

      if (!groupMap.has(uid)) {
        groupMap.set(uid, {
          user: formatted.user,
          isOwn: formatted.isOwn,
          hasUnseen: false,
          unseenCount: 0,
          latestStoryAt: story.createdAt,
          stories: [],
        });
      }

      const group = groupMap.get(uid);
      group.stories.push(formatted);
      if (new Date(story.createdAt).getTime() > new Date(group.latestStoryAt).getTime()) {
        group.latestStoryAt = story.createdAt;
      }
      if (!group.isOwn && !formatted.seen) {
        group.hasUnseen = true;
        group.unseenCount += 1;
      }
    }

    const groups = Array.from(groupMap.values()).sort((a, b) => {
      if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      return (
        new Date(b.latestStoryAt).getTime() -
        new Date(a.latestStoryAt).getTime()
      );
    });

    return res.status(200).json({
      groups,
      myActiveCount,
      myUnreadRepliesCount,
      dailyLimit: MAX_ACTIVE_STORIES_PER_DAY,
    });
  } catch (error) {
    return next(error);
  }
});

// Reply routes mounted before /:id routes so paths never collide.
router.delete("/replies/:replyId", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.replyId)) {
      return res.status(404).json({ message: "Reply not found." });
    }

    const reply = await StoryReply.findById(req.params.replyId);
    if (!reply) {
      return res.status(404).json({ message: "Reply not found." });
    }

    const isOwner = reply.to.equals(req.user._id);
    const isSender = reply.from.equals(req.user._id);
    const isAdmin = req.user.role === "admin";

    if (!isOwner && !isSender && !isAdmin) {
      return res.status(403).json({
        message: "You don't have permission to do that.",
      });
    }

    await Promise.all([
      StoryReply.deleteOne({ _id: reply._id }),
      Report.deleteMany({
        targetType: "story_reply",
        storyReply: reply._id,
      }),
    ]);

    return res.status(200).json({
      message: "Reply deleted.",
      id: reply._id,
      storyId: reply.story,
      wasUnread: !reply.isRead,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/replies/:replyId/report", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.replyId)) {
      return res.status(404).json({ message: "Reply not found." });
    }

    const reply = await StoryReply.findById(req.params.replyId).populate(
      "from",
      "isBanned"
    );
    if (!reply || !reply.from || reply.from.isBanned) {
      return res.status(404).json({ message: "Reply not found." });
    }

    const now = new Date();
    const story = await Story.findOne({
      _id: reply.story,
      expiresAt: { $gt: now },
    }).select("_id");
    if (!story) {
      return res.status(404).json({ message: "Reply not found." });
    }

    const isOwner = reply.to.equals(req.user._id);
    const isAdmin = req.user.role === "admin";
    // Replies are private: only the story owner (or admin) can report them.
    if (!isOwner && !isAdmin) {
      return res.status(404).json({ message: "Reply not found." });
    }

    if (reply.from._id.equals(req.user._id)) {
      return res
        .status(400)
        .json({ message: "You cannot report your own reply." });
    }

    const reason = asTrimmedString(req.body.reason);
    const note = asTrimmedString(req.body.note);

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
      targetType: "story_reply",
      storyReply: reply._id,
      reporter: req.user._id,
    });
    if (existing) {
      return res.status(409).json({
        message: "You already reported this",
      });
    }

    const created = await Report.create({
      targetType: "story_reply",
      story: reply.story,
      storyReply: reply._id,
      reporter: req.user._id,
      reason,
      note,
      status: "pending",
    });

    return res.status(201).json({
      message: "Reply reported. Thank you for keeping CampusNotes safe.",
      reportId: created._id,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "You already reported this" });
    }
    return next(error);
  }
});

router.post("/:id/view", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const found = await findVisibleActiveStory(req.params.id, req.user, {
      allowHiddenForOwner: true,
      allowHiddenForAdmin: true,
    });
    if (!found) {
      return res.status(404).json({ message: "Story not found." });
    }

    const { story, isOwner } = found;
    if (isOwner) {
      return res.status(200).json({
        storyId: story._id,
        viewed: true,
        seen: true,
        viewersCount: Array.isArray(story.viewers) ? story.viewers.length : 0,
      });
    }

    // Atomic conditional push guarantees idempotency even on concurrent requests.
    await Story.updateOne(
      {
        _id: story._id,
        "viewers.user": { $ne: req.user._id },
      },
      {
        $push: {
          viewers: {
            user: req.user._id,
            viewedAt: new Date(),
          },
        },
      }
    );

    return res.status(200).json({
      storyId: story._id,
      viewed: true,
      seen: true,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/like", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    // Hidden, expired, deleted, or banned-user stories strictly return 404.
    const found = await findVisibleActiveStory(req.params.id, req.user);
    if (!found) {
      return res.status(404).json({ message: "Story not found." });
    }

    const { story, isOwner } = found;
    if (isOwner) {
      return res
        .status(400)
        .json({ message: "You cannot like your own story." });
    }

    const now = new Date();

    // Atomic add-if-missing guarantees max 1 like per user even under concurrent taps.
    const addResult = await Story.updateOne(
      {
        _id: story._id,
        "likes.user": { $ne: req.user._id },
      },
      {
        $push: {
          likes: {
            user: req.user._id,
            likedAt: now,
          },
        },
      }
    );

    let liked;
    if (addResult.modifiedCount === 1) {
      liked = true;
    } else {
      await Story.updateOne(
        { _id: story._id },
        { $pull: { likes: { user: req.user._id } } }
      );
      liked = false;
    }

    const updated = await Story.findByIdAndUpdate(
      story._id,
      [{ $set: { likeCount: { $size: "$likes" } } }],
      { new: true }
    )
      .select("likeCount")
      .lean();

    return res.status(200).json({
      storyId: story._id,
      liked,
      likeCount: updated?.likeCount ?? 0,
    });
  } catch (error) {
    return next(error);
  }
});

router.post(
  "/:id/reply",
  requireAuth,
  storyReplyLimiter,
  async (req, res, next) => {
    try {
      if (!ensureDbReady(res)) return;

      // Hidden, expired, deleted, or banned-user stories strictly return 404.
      const found = await findVisibleActiveStory(req.params.id, req.user);
      if (!found) {
        return res.status(404).json({ message: "Story not found." });
      }

      const { story, isOwner } = found;
      if (isOwner) {
        return res
          .status(400)
          .json({ message: "You cannot reply to your own story." });
      }

      const text = asTrimmedString(req.body.text);
      if (!text) {
        return res
          .status(400)
          .json({ message: "Please write a message before sending." });
      }
      if (text.length > 200) {
        return res
          .status(400)
          .json({ message: "Reply cannot exceed 200 characters." });
      }

      const created = await StoryReply.create({
        story: story._id,
        from: req.user._id,
        to: story.user._id,
        text,
        isRead: false,
        expiresAt: story.expiresAt,
      });

      return res.status(201).json({
        reply: {
          id: created._id,
          storyId: story._id,
          text: created.text,
          isRead: false,
          createdAt: created.createdAt,
          from: {
            id: req.user._id,
            name: req.user.name,
            course: req.user.course || "",
            year: req.user.year || "",
            avatar: req.user.avatar || "",
          },
        },
      });
    } catch (error) {
      if (error.name === "ValidationError") {
        const firstMessage = Object.values(error.errors)[0]?.message;
        return res
          .status(400)
          .json({ message: firstMessage || "Invalid reply." });
      }
      return next(error);
    }
  }
);

router.get("/:id/viewers", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Story not found." });
    }

    const now = new Date();
    const story = await Story.findOne({
      _id: req.params.id,
      expiresAt: { $gt: now },
    })
      .populate("viewers.user", "name course year avatar isBanned")
      .lean();

    if (!story) {
      return res.status(404).json({ message: "Story not found." });
    }

    if (String(story.user) !== String(req.user._id)) {
      return res.status(403).json({
        message: "You don't have permission to do that.",
      });
    }

    const viewers = (Array.isArray(story.viewers) ? story.viewers : [])
      .filter((entry) => entry?.user && !entry.user.isBanned)
      .sort(
        (a, b) =>
          new Date(b.viewedAt).getTime() - new Date(a.viewedAt).getTime()
      )
      .map((entry) => ({
        id: entry.user._id,
        name: entry.user.name,
        course: entry.user.course || "",
        year: entry.user.year || "",
        avatar: entry.user.avatar || "",
        viewedAt: entry.viewedAt,
      }));

    return res.status(200).json({
      storyId: story._id,
      count: viewers.length,
      viewers,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id/likes", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Story not found." });
    }

    const now = new Date();
    const story = await Story.findOne({
      _id: req.params.id,
      expiresAt: { $gt: now },
    })
      .populate("likes.user", "name course year avatar isBanned")
      .lean();

    if (!story) {
      return res.status(404).json({ message: "Story not found." });
    }

    if (String(story.user) !== String(req.user._id)) {
      return res.status(403).json({
        message: "You don't have permission to do that.",
      });
    }

    const likes = (Array.isArray(story.likes) ? story.likes : [])
      .filter((entry) => entry?.user && !entry.user.isBanned)
      .sort(
        (a, b) =>
          new Date(b.likedAt).getTime() - new Date(a.likedAt).getTime()
      )
      .map((entry) => ({
        id: entry.user._id,
        name: entry.user.name,
        course: entry.user.course || "",
        year: entry.user.year || "",
        avatar: entry.user.avatar || "",
        likedAt: entry.likedAt,
      }));

    return res.status(200).json({
      storyId: story._id,
      count: likes.length,
      likes,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id/replies", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Story not found." });
    }

    const now = new Date();
    const story = await Story.findOne({
      _id: req.params.id,
      expiresAt: { $gt: now },
    })
      .select("_id user")
      .lean();

    if (!story) {
      return res.status(404).json({ message: "Story not found." });
    }

    if (String(story.user) !== String(req.user._id)) {
      return res.status(403).json({
        message: "You don't have permission to do that.",
      });
    }

    const rawReplies = await StoryReply.find({
      story: story._id,
      to: req.user._id,
    })
      .sort({ createdAt: -1 })
      .populate("from", "name course year avatar isBanned")
      .lean();

    const replies = rawReplies
      .filter((entry) => entry?.from && !entry.from.isBanned)
      .map((entry) => ({
        id: entry._id,
        storyId: entry.story,
        text: entry.text,
        isRead: true,
        createdAt: entry.createdAt,
        from: {
          id: entry.from._id,
          name: entry.from.name,
          course: entry.from.course || "",
          year: entry.from.year || "",
          avatar: entry.from.avatar || "",
        },
      }));

    // Mark unread replies as read when the owner opens the Replies tab.
    const markRes = await StoryReply.updateMany(
      {
        story: story._id,
        to: req.user._id,
        isRead: false,
      },
      { $set: { isRead: true } }
    );

    return res.status(200).json({
      storyId: story._id,
      count: replies.length,
      markedReadCount: markRes?.modifiedCount || 0,
      replies,
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Story not found." });
    }

    const story = await Story.findById(req.params.id);
    if (!story) {
      return res.status(404).json({ message: "Story not found." });
    }

    const isOwner = story.user.equals(req.user._id);
    const isAdmin = req.user.role === "admin";
    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        message: "You don't have permission to do that.",
      });
    }

    await deleteStoryWithMedia(story);
    return res.status(200).json({
      message: "Story deleted.",
      id: story._id,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/report", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Story not found." });
    }

    const now = new Date();
    const story = await Story.findOne({
      _id: req.params.id,
      expiresAt: { $gt: now },
    }).populate("user", "isBanned");

    if (!story || !story.user || story.user.isBanned || story.isHidden) {
      return res.status(404).json({ message: "Story not found." });
    }

    if (story.user._id.equals(req.user._id)) {
      return res
        .status(400)
        .json({ message: "You cannot report your own story." });
    }

    const reason = asTrimmedString(req.body.reason);
    const note = asTrimmedString(req.body.note);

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
      targetType: "story",
      story: story._id,
      reporter: req.user._id,
    });
    if (existing) {
      return res.status(409).json({
        message: "You already reported this",
      });
    }

    const created = await Report.create({
      targetType: "story",
      story: story._id,
      reporter: req.user._id,
      reason,
      note,
      status: "pending",
    });

    const pendingReports = await Report.countDocuments({
      targetType: "story",
      story: story._id,
      status: "pending",
    });

    story.reportCount = pendingReports;
    if (pendingReports >= AUTO_HIDE_REPORT_THRESHOLD && !story.isHidden) {
      story.isHidden = true;
      story.hiddenReason = "Auto-hidden after receiving 5 pending reports";
    }
    await story.save();

    return res.status(201).json({
      message: "Story reported. Thank you for keeping CampusNotes safe.",
      reportId: created._id,
      reportCount: pendingReports,
      autoHidden: Boolean(story.isHidden),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "You already reported this" });
    }
    return next(error);
  }
});

export default router;
