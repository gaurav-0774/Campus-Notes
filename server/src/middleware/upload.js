import multer from "multer";
import path from "path";

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

const POST_MIME_TYPES = new Set(["application/pdf", ...IMAGE_MIME_TYPES]);
const POST_EXTENSIONS = new Set([".pdf", ...IMAGE_EXTENSIONS]);

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
  fileFilter(_req, file, callback) {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (POST_MIME_TYPES.has(file.mimetype) && POST_EXTENSIONS.has(ext)) {
      return callback(null, true);
    }

    const error = new Error(
      "Only PDF and image files (JPG, PNG, WEBP, GIF) are allowed."
    );
    error.status = 400;
    return callback(error);
  },
});

export const avatarUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AVATAR_SIZE_BYTES,
  },
  fileFilter(_req, file, callback) {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (IMAGE_MIME_TYPES.has(file.mimetype) && IMAGE_EXTENSIONS.has(ext)) {
      return callback(null, true);
    }

    const error = new Error(
      "Avatar must be an image file (JPG, PNG, WEBP, GIF)."
    );
    error.status = 400;
    return callback(error);
  },
});
