import { v2 as cloudinary } from "cloudinary";
import path from "path";

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME.trim(),
    api_key: process.env.CLOUDINARY_API_KEY.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET.trim(),
  });
}

/**
 * Returns true when all required Cloudinary credentials are set.
 */
export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

/**
 * Uploads an in-memory file buffer to Cloudinary with resource_type "auto".
 */
export function uploadToCloudinary(
  buffer,
  originalName,
  _mimeType,
  folder = "campusnotes"
) {
  configureCloudinary();

  const safeName = path.basename(originalName || "upload");

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "auto",
        use_filename: true,
        unique_filename: true,
        filename_override: safeName,
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }
        return resolve(result);
      }
    );

    stream.end(buffer);
  });
}

/**
 * Deletes an asset from Cloudinary by public_id and stored resource_type.
 */
export async function deleteFromCloudinary(
  publicId,
  resourceType = "",
  mimeType = ""
) {
  if (!publicId || !isCloudinaryConfigured()) return { result: "skipped" };
  configureCloudinary();

  const candidateTypes = resourceType
    ? [resourceType]
    : mimeType === "application/pdf"
      ? ["image", "raw"]
      : ["image", "raw"];

  let lastResponse = null;
  for (const type of [...new Set(candidateTypes)]) {
    const response = await cloudinary.uploader.destroy(publicId, {
      resource_type: type,
      invalidate: true,
    });
    lastResponse = response;
    if (response?.result === "ok") {
      return response;
    }
  }

  return lastResponse;
}
