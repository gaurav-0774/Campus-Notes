import { v2 as cloudinary } from "cloudinary";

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
 * Uploads an in-memory file buffer to Cloudinary and returns upload metadata.
 */
export function uploadToCloudinary(
  buffer,
  originalName,
  mimeType,
  folder = "campusnotes"
) {
  configureCloudinary();

  const resourceType = mimeType === "application/pdf" ? "raw" : "image";

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType,
        use_filename: true,
        unique_filename: true,
        filename_override: originalName,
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
 * Deletes an asset from Cloudinary by public_id.
 */
export async function deleteFromCloudinary(publicId, mimeType = "") {
  if (!publicId || !isCloudinaryConfigured()) return;
  configureCloudinary();
  const resourceType = mimeType === "application/pdf" ? "raw" : "image";
  await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
}
