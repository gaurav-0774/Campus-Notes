export function asTrimmedString(value) {
  return typeof value === "string" ? value.trim() : "";
}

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

export function formatAdminUser(userDoc, postCount = 0, commentCount = 0) {
  return {
    id: userDoc._id,
    name: userDoc.name,
    email: userDoc.email || "",
    course: userDoc.course,
    year: userDoc.year,
    role: userDoc.role || "student",
    isBanned: Boolean(userDoc.isBanned),
    avatar: userDoc.avatar || "",
    postCount,
    commentCount,
    createdAt: userDoc.createdAt,
  };
}

export function formatComment(commentDoc) {
  const author = commentDoc.author || {};
  return {
    id: commentDoc._id,
    postId: commentDoc.post,
    text: commentDoc.text,
    author: {
      id: author._id || author.id || null,
      name: author.name || "Unknown Student",
      course: author.course || "",
      year: author.year || "",
      avatar: author.avatar || "",
    },
    createdAt: commentDoc.createdAt,
  };
}

export function formatPost(postDoc, currentUser = null) {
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

  const currentUserId = currentUser?._id ? String(currentUser._id) : null;
  const isLiked = Boolean(
    currentUserId &&
      Array.isArray(postDoc.likes) &&
      postDoc.likes.some((uid) => String(uid) === currentUserId)
  );
  const isSaved = Boolean(
    currentUserId &&
      Array.isArray(currentUser?.savedPosts) &&
      currentUser.savedPosts.some((pid) => String(pid) === String(postDoc._id))
  );

  const likesCount =
    typeof postDoc.likesCount === "number"
      ? postDoc.likesCount
      : Array.isArray(postDoc.likes)
        ? postDoc.likes.length
        : 0;

  return {
    id: postDoc._id,
    title: postDoc.title,
    subject: postDoc.subject,
    course: postDoc.course,
    year: postDoc.year,
    type: postDoc.type,
    tags,
    isArchived: Boolean(postDoc.isArchived),
    isHidden: Boolean(postDoc.isHidden),
    hiddenReason: postDoc.hiddenReason || "",
    likesCount,
    commentsCount: postDoc.commentsCount ?? 0,
    savesCount: postDoc.savesCount ?? 0,
    isLiked,
    isSaved,
    fileUrl: postDoc.fileUrl,
    fileName: postDoc.fileName,
    mimeType: postDoc.mimeType,
    fileSize: postDoc.fileSize,
    storage: postDoc.storage,
    cloudinaryPublicId: postDoc.cloudinaryPublicId || "",
    cloudinaryResourceType: postDoc.cloudinaryResourceType || "",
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
