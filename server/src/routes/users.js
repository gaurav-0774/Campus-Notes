import bcrypt from "bcryptjs";
import express from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth.js";
import {
  avatarUploadMiddleware,
  verifyAvatarFileMime,
} from "../middleware/upload.js";
import { Post } from "../models/Post.js";
import { User } from "../models/User.js";
import { asTrimmedString, formatPost, formatPublicProfile } from "../utils/formatters.js";
import { deleteStoredFile, saveUploadedFile } from "../utils/storage.js";

const router = express.Router();

function ensureDbReady(res) {
  if (mongoose.connection.readyState !== 1) {
    res
      .status(503)
      .json({ message: "Database is currently unavailable. Please try again." });
    return false;
  }
  return true;
}

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const [totalPosts, archivedPosts] = await Promise.all([
      Post.countDocuments({ uploader: req.user._id }),
      Post.countDocuments({ uploader: req.user._id, isArchived: true }),
    ]);

    return res.status(200).json({
      user: req.user.toPublicJSON(),
      stats: {
        totalPosts,
        archivedPosts,
        activePosts: totalPosts - archivedPosts,
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/me/saved", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const savedIds = Array.isArray(req.user.savedPosts)
      ? req.user.savedPosts
      : [];

    if (savedIds.length === 0) {
      return res.status(200).json({ posts: [] });
    }

    const posts = await Post.find({
      _id: { $in: savedIds },
      isArchived: { $ne: true },
      isHidden: { $ne: true },
    })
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

router.put(
  "/me",
  requireAuth,
  avatarUploadMiddleware.single("avatar"),
  verifyAvatarFileMime,
  async (req, res, next) => {
    let uploaded = null;
    try {
      if (!ensureDbReady(res)) return;

      const name = asTrimmedString(req.body.name);
      const course = asTrimmedString(req.body.course);
      const year = asTrimmedString(req.body.year);
      const bio =
        req.body.bio !== undefined ? asTrimmedString(req.body.bio) : undefined;
      const shouldRemoveAvatar =
        req.body.removeAvatar === "true" || req.body.removeAvatar === true;

      if (!name || name.length < 2) {
        return res
          .status(400)
          .json({ message: "Name must be at least 2 characters." });
      }
      if (name.length > 80) {
        return res
          .status(400)
          .json({ message: "Name cannot exceed 80 characters." });
      }
      if (!course || course.length > 80) {
        return res
          .status(400)
          .json({ message: "Course is required (max 80 characters)." });
      }
      if (!year || year.length > 40) {
        return res
          .status(400)
          .json({ message: "Year is required (max 40 characters)." });
      }
      if (bio !== undefined && bio.length > 160) {
        return res
          .status(400)
          .json({ message: "Bio cannot exceed 160 characters." });
      }

      const user = await User.findById(req.user._id);
      if (!user) {
        return res.status(404).json({ message: "User not found." });
      }

      const previousAvatar = {
        storage: user.avatarStorage,
        fileUrl: user.avatar,
        cloudinaryPublicId: user.avatarPublicId,
        cloudinaryResourceType: user.avatarResourceType || "",
        mimeType: "image/jpeg",
      };

      if (req.file) {
        uploaded = await saveUploadedFile(req.file, "campusnotes/avatars");
        user.avatar = uploaded.fileUrl;
        user.avatarStorage = uploaded.storage;
        user.avatarPublicId = uploaded.cloudinaryPublicId;
        user.avatarResourceType = uploaded.cloudinaryResourceType || "";
      } else if (shouldRemoveAvatar) {
        user.avatar = "";
        user.avatarStorage = "";
        user.avatarPublicId = "";
        user.avatarResourceType = "";
      }

      user.name = name;
      user.course = course;
      user.year = year;
      if (bio !== undefined) {
        user.bio = bio;
      }

      await user.save();

      if (
        (req.file || shouldRemoveAvatar) &&
        previousAvatar.fileUrl &&
        previousAvatar.storage
      ) {
        await deleteStoredFile(previousAvatar);
      }

      return res.status(200).json({
        user: user.toPublicJSON(),
      });
    } catch (error) {
      if (uploaded) {
        await deleteStoredFile({
          ...uploaded,
          mimeType: req.file?.mimetype || "image/jpeg",
        });
      }
      if (error.name === "ValidationError") {
        const firstMessage = Object.values(error.errors)[0]?.message;
        return res
          .status(400)
          .json({ message: firstMessage || "Invalid profile details." });
      }
      return next(error);
    }
  }
);

router.delete("/me/avatar", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    const previousAvatar = {
      storage: user.avatarStorage,
      fileUrl: user.avatar,
      cloudinaryPublicId: user.avatarPublicId,
      cloudinaryResourceType: user.avatarResourceType || "",
      mimeType: "image/jpeg",
    };

    user.avatar = "";
    user.avatarStorage = "";
    user.avatarPublicId = "";
    user.avatarResourceType = "";
    await user.save();

    if (previousAvatar.fileUrl && previousAvatar.storage) {
      await deleteStoredFile(previousAvatar);
    }

    return res.status(200).json({
      message: "Avatar deleted successfully.",
      user: user.toPublicJSON(),
    });
  } catch (error) {
    return next(error);
  }
});

router.put("/me/password", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        message: "Current password and new password are required.",
      });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({
        message: "New password must be at least 6 characters long.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    const matches = await bcrypt.compare(String(currentPassword), user.password);
    if (!matches) {
      return res.status(400).json({
        message: "Current password is incorrect.",
      });
    }

    user.password = await bcrypt.hash(String(newPassword), 10);
    await user.save();

    return res.status(200).json({
      message: "Password updated successfully.",
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!ensureDbReady(res)) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }

    const user = await User.findById(req.params.id)
      .select("name course year bio avatar createdAt")
      .lean();

    if (!user) {
      return res.status(404).json({ message: "Student profile not found." });
    }

    const posts = await Post.find({
      uploader: user._id,
      isArchived: { $ne: true },
      isHidden: { $ne: true },
    })
      .sort({ createdAt: -1 })
      .populate("uploader", "name course year avatar")
      .lean();

    return res.status(200).json({
      user: formatPublicProfile(user),
      posts: posts.map((post) => formatPost(post, req.user)),
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
