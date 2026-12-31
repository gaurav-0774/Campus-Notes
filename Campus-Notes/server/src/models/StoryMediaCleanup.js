import mongoose from "mongoose";

/**
 * Tracks story media assets so the hourly cleanup job can still delete expired
 * Cloudinary/local files even after MongoDB's TTL monitor removes the Story document.
 * Intentionally has NO TTL index; records are removed only once media deletion succeeds.
 */
const storyMediaCleanupSchema = new mongoose.Schema({
  storyId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    unique: true,
  },
  storage: {
    type: String,
    enum: ["cloudinary", "local"],
    required: true,
  },
  publicId: {
    type: String,
    default: "",
  },
  resourceType: {
    type: String,
    default: "image",
  },
  fileUrl: {
    type: String,
    default: "",
  },
  expiresAt: {
    type: Date,
    required: true,
    index: true,
  },
  attempts: {
    type: Number,
    default: 0,
  },
  lastError: {
    type: String,
    default: "",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

export const StoryMediaCleanup = mongoose.model(
  "StoryMediaCleanup",
  storyMediaCleanupSchema
);
