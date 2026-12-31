import mongoose from "mongoose";

export const STORY_TYPES = ["image", "text"];
export const STORY_TAG_LABELS = ["", "Exam Alert", "Notes", "Notice"];
export const STORY_BG_IDS = [
  "indigo",
  "purple",
  "ocean",
  "sunset",
  "emerald",
  "midnight",
];

// Default lifetime: 24 hours.
export const STORY_TTL_MS = 24 * 60 * 60 * 1000;

export function getStoryExpiresAt(fromDate = new Date()) {
  const baseMs = fromDate instanceof Date ? fromDate.getTime() : Date.now();
  return new Date(baseMs + STORY_TTL_MS);
}

const viewerSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    viewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const likeSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    likedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const storyTagSchema = new mongoose.Schema(
  {
    subject: {
      type: String,
      trim: true,
      maxlength: [60, "Subject tag cannot exceed 60 characters"],
      default: "",
    },
    label: {
      type: String,
      enum: {
        values: STORY_TAG_LABELS,
        message: "Tag label must be Exam Alert, Notes, or Notice",
      },
      default: "",
    },
  },
  { _id: false }
);

const storySchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  type: {
    type: String,
    enum: {
      values: STORY_TYPES,
      message: "Story type must be image or text",
    },
    required: true,
  },
  mediaUrl: {
    type: String,
    default: "",
  },
  publicId: {
    type: String,
    default: "",
  },
  resourceType: {
    type: String,
    default: "",
  },
  storage: {
    type: String,
    enum: ["", "cloudinary", "local"],
    default: "",
  },
  text: {
    type: String,
    trim: true,
    maxlength: [200, "Story text cannot exceed 200 characters"],
    default: "",
  },
  bg: {
    type: String,
    enum: {
      values: STORY_BG_IDS,
      message: "Please choose a valid background style",
    },
    default: "indigo",
  },
  caption: {
    type: String,
    trim: true,
    maxlength: [120, "Caption cannot exceed 120 characters"],
    default: "",
  },
  tag: {
    type: storyTagSchema,
    default: () => ({ subject: "", label: "" }),
  },
  viewers: {
    type: [viewerSchema],
    default: [],
  },
  likes: {
    type: [likeSchema],
    default: [],
  },
  likeCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  reportCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  isHidden: {
    type: Boolean,
    default: false,
  },
  hiddenReason: {
    type: String,
    default: "",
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

// MongoDB TTL index: removes expired story documents automatically (monitor runs ~every 60s).
storySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
storySchema.index({ user: 1, createdAt: -1 });
storySchema.index({ isHidden: 1, expiresAt: 1, createdAt: -1 });

export const Story = mongoose.model("Story", storySchema);
