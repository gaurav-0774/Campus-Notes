import cron from "node-cron";
import fs from "fs/promises";
import path from "path";
import mongoose from "mongoose";
import {
  deleteFromCloudinary,
  isCloudinaryConfigured,
} from "../config/cloudinary.js";
import { Report } from "../models/Report.js";
import { Story } from "../models/Story.js";
import { StoryMediaCleanup } from "../models/StoryMediaCleanup.js";
import { StoryReply } from "../models/StoryReply.js";
import { UPLOADS_DIR } from "../utils/storage.js";

let cleanupRunning = false;
let cronTask = null;

/**
 * Deletes a single story media file from Cloudinary or local disk.
 * Treats already-missing files ("not found" / ENOENT) as success so cleanup is idempotent.
 */
export async function deleteStoryMediaAsset({
  storage,
  publicId = "",
  resourceType = "image",
  fileUrl = "",
}) {
  if (!storage) {
    return { ok: true, result: "none" };
  }

  try {
    if (storage === "cloudinary") {
      if (!publicId) {
        return { ok: true, result: "missing_public_id" };
      }
      if (!isCloudinaryConfigured()) {
        return { ok: false, error: "Cloudinary is not configured" };
      }
      const res = await deleteFromCloudinary(
        publicId,
        resourceType || "image",
        "image/jpeg"
      );
      if (
        res?.result === "ok" ||
        res?.result === "not found" ||
        res?.result === "skipped"
      ) {
        return { ok: true, result: res.result };
      }
      return {
        ok: false,
        error: `Unexpected Cloudinary response: ${res?.result || "unknown"}`,
      };
    }

    if (storage === "local" && fileUrl) {
      const safeName = path.basename(fileUrl);
      if (!safeName || safeName === ".gitkeep") {
        return { ok: true, result: "skipped" };
      }
      const localPath = path.join(UPLOADS_DIR, safeName);
      await fs.unlink(localPath);
      return { ok: true, result: "ok" };
    }

    return { ok: true, result: "skipped" };
  } catch (error) {
    if (error?.code === "ENOENT") {
      return { ok: true, result: "not_found" };
    }
    return {
      ok: false,
      error: error?.error?.message || error?.message || "Media delete failed",
    };
  }
}

/**
 * Records a pending cleanup entry so failed deletions or TTL-removed stories
 * are retried safely by the hourly cron job.
 */
export async function ensureMediaCleanupRecord({
  storyId,
  storage,
  publicId = "",
  resourceType = "image",
  fileUrl = "",
  expiresAt = new Date(0),
}) {
  if (!storyId || !storage || (!publicId && !fileUrl)) return;
  await StoryMediaCleanup.findOneAndUpdate(
    { storyId },
    {
      $setOnInsert: {
        storyId,
        storage,
        publicId,
        resourceType: resourceType || "image",
        fileUrl,
        expiresAt,
      },
    },
    { upsert: true }
  );
}

/**
 * Deletes a single story document, its reports, and its stored media file.
 * Safe to re-run: if media deletion fails temporarily, the cleanup record stays
 * queued for the hourly cron job with expiresAt set to now.
 */
export async function deleteStoryWithMedia(story) {
  if (!story) return { mediaDeleted: false };

  const storyId = story._id;
  const mediaMeta = {
    storage: story.storage || "",
    publicId: story.publicId || "",
    resourceType: story.resourceType || "image",
    fileUrl: story.mediaUrl || "",
  };
  const hasMedia = Boolean(
    story.type === "image" &&
      mediaMeta.storage &&
      (mediaMeta.publicId || mediaMeta.fileUrl)
  );

  await Promise.all([
    Story.deleteOne({ _id: storyId }),
    StoryReply.deleteMany({ story: storyId }),
    Report.deleteMany({
      targetType: { $in: ["story", "story_reply"] },
      story: storyId,
    }),
  ]);

  if (!hasMedia) {
    await StoryMediaCleanup.deleteOne({ storyId });
    return { mediaDeleted: true };
  }

  const mediaResult = await deleteStoryMediaAsset(mediaMeta);
  if (mediaResult.ok) {
    await StoryMediaCleanup.deleteOne({ storyId });
    return { mediaDeleted: true, result: mediaResult.result };
  }

  console.error("[Story Media Delete Failed]", storyId, mediaResult.error);
  await StoryMediaCleanup.findOneAndUpdate(
    { storyId },
    {
      $set: {
        storage: mediaMeta.storage,
        publicId: mediaMeta.publicId,
        resourceType: mediaMeta.resourceType,
        fileUrl: mediaMeta.fileUrl,
        expiresAt: new Date(0),
        lastError: mediaResult.error || "Unknown error",
      },
      $inc: { attempts: 1 },
    },
    { upsert: true }
  );
  return { mediaDeleted: false, error: mediaResult.error };
}

/**
 * Idempotent cleanup job for expired stories and orphaned story media files.
 * Handles BOTH:
 *   1) Expired Story documents not yet swept by MongoDB's ~60s TTL monitor.
 *   2) Expired StoryMediaCleanup entries whose Story documents were already deleted by TTL
 *      (or failed deletion on a previous attempt).
 */
export async function cleanupExpiredStories() {
  if (cleanupRunning) {
    return { skipped: true };
  }

  if (mongoose.connection.readyState !== 1) {
    return { skipped: true, reason: "db_not_connected" };
  }

  cleanupRunning = true;
  const now = new Date();
  let expiredStoriesDeleted = 0;
  let orphanRepliesDeleted = 0;
  let cleanupRecordsProcessed = 0;
  let mediaDeleted = 0;
  let mediaFailed = 0;

  try {
    // 1. Clean any expired Story docs still present before MongoDB TTL sweep
    const expiredStories = await Story.find({
      expiresAt: { $lte: now },
    }).lean();

    if (expiredStories.length > 0) {
      const expiredIds = expiredStories.map((s) => s._id);

      for (const story of expiredStories) {
        if (
          story.type === "image" &&
          story.storage &&
          (story.publicId || story.mediaUrl)
        ) {
          await ensureMediaCleanupRecord({
            storyId: story._id,
            storage: story.storage,
            publicId: story.publicId,
            resourceType: story.resourceType || "image",
            fileUrl: story.mediaUrl,
            expiresAt: story.expiresAt,
          });
        }
      }

      const [storyDelRes, replyDelRes] = await Promise.all([
        Story.deleteMany({ _id: { $in: expiredIds } }),
        StoryReply.deleteMany({ story: { $in: expiredIds } }),
        Report.deleteMany({
          targetType: { $in: ["story", "story_reply"] },
          story: { $in: expiredIds },
        }),
      ]);
      expiredStoriesDeleted = storyDelRes?.deletedCount || 0;
      orphanRepliesDeleted += replyDelRes?.deletedCount || 0;
    }

    // 1b. Sweep orphaned replies/reports whose parent Story was already deleted by MongoDB TTL
    const replyStoryIds = await StoryReply.distinct("story");
    if (replyStoryIds.length > 0) {
      const liveStories = await Story.find({
        _id: { $in: replyStoryIds },
        expiresAt: { $gt: now },
      })
        .select("_id")
        .lean();
      const liveSet = new Set(liveStories.map((s) => String(s._id)));
      const orphanStoryIds = replyStoryIds.filter(
        (sid) => !liveSet.has(String(sid))
      );
      if (orphanStoryIds.length > 0) {
        const [orphanReplyRes] = await Promise.all([
          StoryReply.deleteMany({ story: { $in: orphanStoryIds } }),
          Report.deleteMany({
            targetType: { $in: ["story", "story_reply"] },
            story: { $in: orphanStoryIds },
          }),
        ]);
        orphanRepliesDeleted += orphanReplyRes?.deletedCount || 0;
      }
    }

    // Also clear any orphaned story/story_reply reports pointing at expired/TTL-deleted stories
    const reportStoryIds = await Report.distinct("story", {
      targetType: { $in: ["story", "story_reply"] },
      story: { $ne: null },
    });
    if (reportStoryIds.length > 0) {
      const liveRepStories = await Story.find({
        _id: { $in: reportStoryIds },
        expiresAt: { $gt: now },
      })
        .select("_id")
        .lean();
      const liveRepSet = new Set(liveRepStories.map((s) => String(s._id)));
      const deadRepStoryIds = reportStoryIds.filter(
        (sid) => !liveRepSet.has(String(sid))
      );
      if (deadRepStoryIds.length > 0) {
        await Report.deleteMany({
          targetType: { $in: ["story", "story_reply"] },
          story: { $in: deadRepStoryIds },
        });
      }
    }

    // 2. Process all due media cleanup entries (safe to re-run)
    const dueCleanups = await StoryMediaCleanup.find({
      expiresAt: { $lte: now },
    })
      .sort({ expiresAt: 1 })
      .limit(200)
      .lean();

    for (const item of dueCleanups) {
      cleanupRecordsProcessed += 1;
      const result = await deleteStoryMediaAsset({
        storage: item.storage,
        publicId: item.publicId,
        resourceType: item.resourceType,
        fileUrl: item.fileUrl,
      });

      if (result.ok) {
        await StoryMediaCleanup.deleteOne({ _id: item._id });
        mediaDeleted += 1;
      } else {
        mediaFailed += 1;
        await StoryMediaCleanup.updateOne(
          { _id: item._id },
          {
            $inc: { attempts: 1 },
            $set: { lastError: result.error || "Unknown error" },
          }
        );
        console.error(
          "[Story Cleanup Retry Queued]",
          item.storyId,
          result.error
        );
      }
    }

    if (
      expiredStoriesDeleted > 0 ||
      orphanRepliesDeleted > 0 ||
      mediaDeleted > 0 ||
      mediaFailed > 0
    ) {
      console.log("[Story Cleanup]", {
        expiredStoriesDeleted,
        orphanRepliesDeleted,
        cleanupRecordsProcessed,
        mediaDeleted,
        mediaFailed,
      });
    }

    return {
      skipped: false,
      expiredStoriesDeleted,
      orphanRepliesDeleted,
      cleanupRecordsProcessed,
      mediaDeleted,
      mediaFailed,
    };
  } catch (error) {
    console.error("[Story Cleanup Error]", error);
    return { skipped: false, error: error.message };
  } finally {
    cleanupRunning = false;
  }
}

/**
 * Starts the hourly node-cron cleanup job for expired stories and Cloudinary files.
 */
export function startStoryCleanupJob() {
  if (cronTask) return cronTask;

  cronTask = cron.schedule("0 * * * *", () => {
    cleanupExpiredStories();
  });
  console.log("Story cleanup cron job scheduled (hourly)");
  return cronTask;
}
