import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import {
  deleteFromCloudinary,
  isCloudinaryConfigured,
  uploadToCloudinary,
} from "../config/cloudinary.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const UPLOADS_DIR = path.resolve(__dirname, "../../uploads");

function sanitizeExtension(originalName, mimeType) {
  const ext = path.extname(originalName || "").toLowerCase();
  if (ext) return ext;
  if (mimeType === "application/pdf") return ".pdf";
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "image/gif") return ".gif";
  return ".jpg";
}

/**
 * Saves an uploaded Multer file to Cloudinary if configured, else to server/uploads.
 */
export async function saveUploadedFile(file, folder = "campusnotes") {
  if (isCloudinaryConfigured()) {
    const result = await uploadToCloudinary(
      file.buffer,
      file.originalname,
      file.mimetype,
      folder
    );
    return {
      fileUrl: result.secure_url,
      storage: "cloudinary",
      cloudinaryPublicId: result.public_id || "",
      cloudinaryResourceType: result.resource_type || "",
    };
  }

  if (process.env.NODE_ENV === "production") {
    const err = new Error(
      "Cloudinary credentials are required in production."
    );
    err.status = 500;
    throw err;
  }

  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  const ext = sanitizeExtension(file.originalname, file.mimetype);
  const storedFileName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
  const destinationPath = path.join(UPLOADS_DIR, storedFileName);
  await fs.writeFile(destinationPath, file.buffer);

  return {
    fileUrl: `/uploads/${storedFileName}`,
    storage: "local",
    cloudinaryPublicId: "",
    cloudinaryResourceType: "",
  };
}

/**
 * Deletes a stored file from Cloudinary or server/uploads without throwing if missing.
 */
export async function deleteStoredFile({
  storage,
  fileUrl,
  cloudinaryPublicId,
  cloudinaryResourceType = "",
  mimeType = "",
}) {
  try {
    if (storage === "cloudinary") {
      await deleteFromCloudinary(
        cloudinaryPublicId,
        cloudinaryResourceType,
        mimeType
      );
      return;
    }

    if (storage === "local" && fileUrl) {
      const safeName = path.basename(fileUrl);
      if (!safeName || safeName === ".gitkeep") return;
      const localPath = path.join(UPLOADS_DIR, safeName);
      await fs.unlink(localPath);
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Failed to remove stored file:", error.message);
    }
  }
}
