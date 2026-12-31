import { normalizePickedFile } from "./files.js";

export const MAX_STORY_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const STORY_CAPTION_MAX = 120;
export const STORY_TEXT_MAX = 200;
export const STORY_SUBJECT_MAX = 60;
export const STORY_DAILY_LIMIT = 5;
export const STORY_DURATION_MS = 5000;
export const STORY_TARGET_WIDTH = 1080;

export const STORY_TAG_LABELS = ["", "Exam Alert", "Notes", "Notice"];

export const STORY_GRADIENTS = [
  {
    id: "indigo",
    label: "Indigo",
    css: "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
  },
  {
    id: "purple",
    label: "Berry",
    css: "linear-gradient(135deg, #7c3aed 0%, #db2777 100%)",
  },
  {
    id: "ocean",
    label: "Ocean",
    css: "linear-gradient(135deg, #2563eb 0%, #06b6d4 100%)",
  },
  {
    id: "sunset",
    label: "Sunset",
    css: "linear-gradient(135deg, #ea580c 0%, #db2777 100%)",
  },
  {
    id: "emerald",
    label: "Emerald",
    css: "linear-gradient(135deg, #059669 0%, #0d9488 100%)",
  },
  {
    id: "midnight",
    label: "Midnight",
    css: "linear-gradient(135deg, #1e1b4b 0%, #4338ca 100%)",
  },
];

export function getStoryGradientCss(bgId) {
  const match = STORY_GRADIENTS.find((item) => item.id === bgId);
  return match ? match.css : STORY_GRADIENTS[0].css;
}

export function formatStoryTimeShort(isoDate) {
  if (!isoDate) return "";
  const diffSeconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000)
  );
  if (diffSeconds < 60) return "Now";
  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return "1d";
}

export function formatStoryTimeRemaining(expiresAt) {
  if (!expiresAt) return "";
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const mins = Math.ceil(diffMs / 60000);
  if (mins < 60) return `${mins}m left`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m left` : `${hrs}h left`;
}

export function formatStoryTag(tag) {
  const label = tag?.label?.trim() || "";
  const subject = tag?.subject?.trim() || "";
  if (label && subject) return `${label} · ${subject}`;
  return label || subject || "";
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read image."));
    img.src = src;
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Normalizes and compresses a picked story image (JPG/PNG/WEBP, max 5MB) to ~1080px wide.
 * Never throws technical messages; falls back to the validated original if canvas is unavailable.
 */
export async function compressStoryImage(
  rawFile,
  { maxWidth = STORY_TARGET_WIDTH, quality = 0.82 } = {}
) {
  const normalized = normalizePickedFile(rawFile, { allowPdf: false });
  if (!normalized) {
    const err = new Error("Story image must be a JPG, PNG, or WEBP file.");
    err.isFriendly = true;
    throw err;
  }

  if (normalized.size > MAX_STORY_IMAGE_BYTES) {
    const err = new Error("Story image is too large. Maximum allowed size is 5MB.");
    err.isFriendly = true;
    throw err;
  }

  const objectUrl = URL.createObjectURL(normalized);
  try {
    const img = await loadImageElement(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return normalized;
    }

    const scale = srcW > maxWidth ? maxWidth / srcW : 1;
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return normalized;
    }

    const keepPng = normalized.type === "image/png" && normalized.size < 600 * 1024;
    const outputMime =
      normalized.type === "image/webp"
        ? "image/webp"
        : keepPng
          ? "image/png"
          : "image/jpeg";

    if (outputMime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    let blob = await canvasToBlob(canvas, outputMime, quality);
    if (!blob && outputMime !== "image/jpeg") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
    }

    if (!blob) {
      return normalized;
    }

    // If compression made it larger and it didn't need resizing, keep original.
    if (scale === 1 && blob.size >= normalized.size) {
      return normalized;
    }

    const ext =
      blob.type === "image/webp"
        ? ".webp"
        : blob.type === "image/png"
          ? ".png"
          : ".jpg";
    const baseName = normalized.name.replace(/\.[^.]+$/, "") || "story";
    return new File([blob], `${baseName}${ext}`, {
      type: blob.type || "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return normalized;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
