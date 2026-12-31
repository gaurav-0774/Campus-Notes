import mongoose from "mongoose";

export const REPORT_REASONS = [
  "Spam",
  "Copyrighted content",
  "Inappropriate",
  "Wrong or misleading",
  "Other",
];

export const REPORT_STATUSES = ["pending", "resolved", "dismissed"];

const reportSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: ["post", "comment", "story", "story_reply"],
      required: true,
    },
    post: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
      default: null,
      index: true,
    },
    comment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
      index: true,
    },
    story: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Story",
      default: null,
      index: true,
    },
    storyReply: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StoryReply",
      default: null,
      index: true,
    },
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      enum: {
        values: REPORT_REASONS,
        message: "Please choose a valid report reason",
      },
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: [200, "Note cannot exceed 200 characters"],
      default: "",
    },
    status: {
      type: String,
      enum: REPORT_STATUSES,
      default: "pending",
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

reportSchema.index(
  { post: 1, reporter: 1 },
  {
    unique: true,
    partialFilterExpression: { targetType: "post" },
  }
);

reportSchema.index(
  { comment: 1, reporter: 1 },
  {
    unique: true,
    partialFilterExpression: { targetType: "comment" },
  }
);

reportSchema.index(
  { story: 1, reporter: 1 },
  {
    unique: true,
    partialFilterExpression: { targetType: "story" },
  }
);

reportSchema.index(
  { storyReply: 1, reporter: 1 },
  {
    unique: true,
    partialFilterExpression: { targetType: "story_reply" },
  }
);

export const Report = mongoose.model("Report", reportSchema);
