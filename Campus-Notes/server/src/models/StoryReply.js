import mongoose from "mongoose";

/**
 * Private reply to a Story. Visible only to the story owner (and the sender
 * for their own reply), never exposed publicly.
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
});

storyReplySchema.index({ story: 1, createdAt: -1 });
storyReplySchema.index({ to: 1, isRead: 1 });

export const StoryReply = mongoose.model("StoryReply", storyReplySchema);
