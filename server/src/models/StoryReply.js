import mongoose from "mongoose";
import { getStoryExpiresAt } from "./Story.js";

/**
 * Private reply to a Story. Visible only to the story owner (and the sender
 * when returned on creation), never exposed publicly.
 * Includes expiresAt matching the parent story with a MongoDB TTL index so
 * replies expire automatically alongside their story.
 */
const storyReplySchema = new mongoose.Schema({
  story: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Story",
    required: true,
    index: true,
  },
  from: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  to: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  text: {
    type: String,
    required: [true, "Reply text is required"],
    trim: true,
    minlength: [1, "Reply cannot be empty"],
    maxlength: [200, "Reply cannot exceed 200 characters"],
  },
  isRead: {
    type: Boolean,
    default: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  expiresAt: {
    type: Date,
    required: true,
    default: () => getStoryExpiresAt(new Date()),
  },
});

storyReplySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
storyReplySchema.index({ story: 1, createdAt: -1 });
storyReplySchema.index({ to: 1, isRead: 1 });

export const StoryReply = mongoose.model("StoryReply", storyReplySchema);
