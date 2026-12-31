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

/**
 * Queries Cloudinary Admin usage API; returns null cleanly if unconfigured or unavailable.
 */
export async function getCloudinaryUsage() {
  if (!isCloudinaryConfigured()) return null;
  configureCloudinary();

  try {
    const usage = await cloudinary.api.usage();
    const storageUsedBytes = Number(usage?.storage?.usage);
    const storageLimitBytes = Number(usage?.storage?.limit);
    const creditsUsed = Number(usage?.credits?.usage);
    const creditsLimit = Number(usage?.credits?.limit);
    const filesCount = Number.isFinite(Number(usage?.objects?.usage))
      ? Number(usage.objects.usage)
      : Number.isFinite(Number(usage?.resources))
        ? Number(usage.resources)
        : null;

    if (Number.isFinite(storageUsedBytes) && storageLimitBytes > 0) {
      return {
        mode: "bytes",
        used: storageUsedBytes,
        limit: storageLimitBytes,
        usedPercent: Math.min(
          100,
          Math.round((storageUsedBytes / storageLimitBytes) * 1000) / 10
        ),
        plan: usage?.plan || "",
        filesCount,
      };
    }

    if (Number.isFinite(creditsUsed) && creditsLimit > 0) {
      return {
        mode: "credits",
        used: creditsUsed,
        limit: creditsLimit,
        usedPercent: Math.min(
          100,
          Math.round((creditsUsed / creditsLimit) * 1000) / 10
        ),
        plan: usage?.plan || "",
        filesCount,
        storageBytes: Number.isFinite(storageUsedBytes) ? storageUsedBytes : null,
      };
    }

    return null;
  } catch (error) {
    console.error(
      "Failed to fetch Cloudinary usage:",
      error?.error?.message || error?.message || "Unknown Cloudinary error"
    );
    return null;
  }
}
