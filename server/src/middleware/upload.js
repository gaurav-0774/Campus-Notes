import multer from "multer";
import path from "path";

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_STORY_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

const POST_MIME_TYPES = new Set(["application/pdf", ...IMAGE_MIME_TYPES]);
const POST_EXTENSIONS = new Set([".pdf", ...IMAGE_EXTENSIONS]);

/**
 * Detects real MIME type from file magic bytes (PDF, JPG, PNG, WEBP).
 */
export function detectMimeFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;

  // PDF: "%PDF-"
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // WEBP: "RIFF".... "WEBP"
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Middleware verifying the uploaded buffer's real binary signature matches an allowed type.
 */
export function verifyUploadedFileMime(allowedSet, errorMessage) {
  return (req, res, next) => {
    if (!req.file) return next();

    const detected = detectMimeFromBuffer(req.file.buffer);
    if (!detected || !allowedSet.has(detected)) {
      return res.status(400).json({ message: errorMessage });
    }

    // Normalize declared mimetype to the verified binary mimetype
    req.file.mimetype = detected;
    return next();
  };
}

export const verifyPostFileMime = verifyUploadedFileMime(
  POST_MIME_TYPES,
  "Invalid file content. Only PDF, JPG, PNG, and WEBP files are allowed."
);

export const verifyAvatarFileMime = verifyUploadedFileMime(
  IMAGE_MIME_TYPES,
  "Invalid image content. Avatar must be a valid JPG, PNG, or WEBP image."
);

export const verifyStoryImageMime = verifyUploadedFileMime(
  IMAGE_MIME_TYPES,
  "Invalid image content. Story image must be a valid JPG, PNG, or WEBP image."
);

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
      "Only PDF, JPG, PNG, and WEBP files are allowed."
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
      "Avatar must be a JPG, PNG, or WEBP image."
    );
    error.status = 400;
    return callback(error);
  },
});

export const storyImageUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_STORY_IMAGE_SIZE_BYTES,
  },
  fileFilter(_req, file, callback) {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (IMAGE_MIME_TYPES.has(file.mimetype) && IMAGE_EXTENSIONS.has(ext)) {
      return callback(null, true);
    }

    const error = new Error(
      "Story image must be a JPG, PNG, or WEBP image."
    );
    error.status = 400;
    return callback(error);
  },
});
