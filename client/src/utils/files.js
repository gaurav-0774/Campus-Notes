const EXT_TO_MIME = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const MIME_TO_EXT = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

/**
 * Normalizes MIME type and filename extension for picked files (especially Android WebView picks).
 */
export function normalizePickedFile(file, { allowPdf = true } = {}) {
  if (!file) return null;

  const rawName = String(file.name || "campusnotes-file").trim();
  const dotIdx = rawName.lastIndexOf(".");
  const rawExt = dotIdx !== -1 ? rawName.slice(dotIdx).toLowerCase() : "";
  const rawMime = String(file.type || "").toLowerCase().trim();

  const isAllowedMime = (mime) =>
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/png" ||
    mime === "image/webp" ||
    (allowPdf && mime === "application/pdf");

  const mimeFromExt =
    EXT_TO_MIME[rawExt] && isAllowedMime(EXT_TO_MIME[rawExt])
      ? EXT_TO_MIME[rawExt]
      : "";

  let canonicalMime = "";
  if (isAllowedMime(rawMime)) {
    canonicalMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
  } else if (
    (!rawMime || rawMime === "application/octet-stream") &&
    mimeFromExt
  ) {
    canonicalMime = mimeFromExt;
  }

  if (!canonicalMime) {
    return null;
  }

  const normalizedExt = mimeFromExt ? rawExt : MIME_TO_EXT[canonicalMime];
  const normalizedName = mimeFromExt
    ? rawName
    : `${rawName}${normalizedExt}`;

  if (file.type === canonicalMime && file.name === normalizedName) {
    return file;
  }

  return new File([file], normalizedName, {
    type: canonicalMime,
    lastModified: file.lastModified || Date.now(),
  });
}
