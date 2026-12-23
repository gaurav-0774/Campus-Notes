import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [80, "Name cannot exceed 80 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please enter a valid email address"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters"],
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
    bio: {
      type: String,
      trim: true,
      maxlength: [160, "Bio cannot exceed 160 characters"],
      default: "",
    },
    avatar: {
      type: String,
      default: "",
    },
    avatarStorage: {
      type: String,
      enum: ["", "cloudinary", "local"],
      default: "",
    },
    avatarPublicId: {
      type: String,
      default: "",
    },
    avatarResourceType: {
      type: String,
      default: "",
    },
    role: {
      type: String,
      enum: ["student", "admin"],
      default: "student",
    },
    isBanned: {
      type: Boolean,
      default: false,
    },
    savedPosts: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Post",
      },
    ],
  },
  {
    timestamps: true,
  }
);

userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    course: this.course,
    year: this.year,
    bio: this.bio || "",
    avatar: this.avatar || "",
    role: this.role || "student",
    isBanned: Boolean(this.isBanned),
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model("User", userSchema);
