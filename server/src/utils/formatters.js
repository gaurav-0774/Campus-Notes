/**
 * Normalizes comma-separated or array tags into a deduplicated list.
 */
export function normalizeTags(rawTags) {
  const parts = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === "string"
      ? rawTags.split(",")
      : [];

  const seen = new Set();
  const result = [];

  for (const raw of parts) {
    const cleaned = String(raw || "")
      .trim()
      .replace(/^#+/, "")
      .slice(0, 40);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= 10) break;
  }

  return result;
}

export function formatPublicProfile(userDoc) {
  return {
    id: userDoc._id,
    name: userDoc.name,
    course: userDoc.course,
    year: userDoc.year,
    bio: userDoc.bio || "",
    avatar: userDoc.avatar || "",
    createdAt: userDoc.createdAt,
  };
}

export function formatPost(postDoc) {
  const uploader = postDoc.uploader || {};
  const fallbackTags = [
    postDoc.type,
    postDoc.subject,
    postDoc.course,
    postDoc.year,
  ].filter(Boolean);
  const tags =
    Array.isArray(postDoc.tags) && postDoc.tags.length > 0
      ? postDoc.tags
      : fallbackTags;

  return {
    id: postDoc._id,
    title: postDoc.title,
    subject: postDoc.subject,
    course: postDoc.course,
    year: postDoc.year,
    type: postDoc.type,
    tags,
    isArchived: Boolean(postDoc.isArchived),
    fileUrl: postDoc.fileUrl,
    fileName: postDoc.fileName,
    mimeType: postDoc.mimeType,
    fileSize: postDoc.fileSize,
    storage: postDoc.storage,
    uploader: {
      id: uploader._id || uploader.id || null,
      name: uploader.name || "Unknown Student",
      course: uploader.course || "",
      year: uploader.year || "",
      avatar: uploader.avatar || "",
    },
    createdAt: postDoc.createdAt,
    updatedAt: postDoc.updatedAt,
  };
}
