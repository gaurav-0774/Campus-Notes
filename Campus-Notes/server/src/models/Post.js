import mongoose from "mongoose";

export const POST_TYPES = ["Notes", "Question Paper"];

const postSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: [140, "Title cannot exceed 140 characters"],
    },
    subject: {
      type: String,
      required: [true, "Subject is required"],
      trim: true,
      maxlength: [80, "Subject cannot exceed 80 characters"],
    },
    course: {
      type: String,
      required: [true, "Course is required"],
      trim: true,
      maxlength: [80, "Course cannot exceed 80 characters"],
    },
    year: {
      type: String,
      required: [true, "Year is required"],
      trim: true,
      maxlength: [40, "Year cannot exceed 40 characters"],
    },
    type: {
      type: String,
      required: [true, "Post type is required"],
      enum: {
        values: POST_TYPES,
        message: "Type must be Notes or Question Paper",
      },
    },
    tags: {
      type: [String],
      default: [],
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    isHidden: {
      type: Boolean,
      default: false,
    },
    hiddenReason: {
      type: String,
      default: "",
    },
    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    likesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    commentsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    savesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    fileUrl: {
      type: String,
      required: true,
    },
    fileName: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
    },
    storage: {
      type: String,
      enum: ["cloudinary", "local"],
      required: true,
    },
    cloudinaryPublicId: {
      type: String,
      default: "",
    },
    cloudinaryResourceType: {
      type: String,
      default: "",
    },
    uploader: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

postSchema.index({ createdAt: -1 });
postSchema.index({ uploader: 1, isArchived: 1, createdAt: -1 });
postSchema.index({ isArchived: 1, isHidden: 1, createdAt: -1 });
postSchema.index({ isArchived: 1, isHidden: 1, likesCount: -1, createdAt: -1 });
postSchema.index(
  { title: "text", subject: "text", tags: "text" },
  { name: "post_text_search" }
);

export const Post = mongoose.model("Post", postSchema);
