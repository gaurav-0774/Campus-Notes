import mongoose from "mongoose";

const adminLogSchema = new mongoose.Schema({
  adminId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  action: {
    type: String,
    required: true,
    trim: true,
  },
  deletedUserId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
  },
  deletedUserName: {
    type: String,
    required: true,
    trim: true,
  },
  deletedUserEmail: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true,
  },
});

export const AdminLog = mongoose.model("AdminLog", adminLogSchema);
