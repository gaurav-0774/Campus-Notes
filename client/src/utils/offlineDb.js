import { openDB } from "idb";
import { logDevError } from "./errors.js";

const DB_NAME = "campusnotes-offline";
const DB_VERSION = 1;

const STORE_OFFLINE_POSTS = "offline_posts";
const STORE_FEED_CACHE = "feed_cache";
const STORE_OUTBOX = "upload_outbox";

let dbPromise = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_OFFLINE_POSTS)) {
          const offlineStore = db.createObjectStore(STORE_OFFLINE_POSTS, {
            keyPath: "id",
          });
          offlineStore.createIndex("savedAt", "savedAt");
        }
        if (!db.objectStoreNames.contains(STORE_FEED_CACHE)) {
          db.createObjectStore(STORE_FEED_CACHE, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          const outboxStore = db.createObjectStore(STORE_OUTBOX, {
            keyPath: "id",
          });
          outboxStore.createIndex("userId", "userId");
          outboxStore.createIndex("createdAt", "createdAt");
        }
      },
    });
  }
  return dbPromise;
}

function isQuotaError(error) {
  return (
    error?.name === "QuotaExceededError" ||
    error?.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    /quota/i.test(error?.message || "")
  );
}

function normalizeIdbError(error, fallbackMessage) {
  logDevError("Offline storage", error);
  if (isQuotaError(error)) {
    const quotaErr = new Error(
      "Offline storage is full. Remove some saved offline files to free space."
    );
    quotaErr.name = "QuotaExceededError";
    quotaErr.isFriendly = true;
    return quotaErr;
  }
  const friendlyErr = new Error(fallbackMessage);
  friendlyErr.isFriendly = true;
  return friendlyErr;
}

// ---------- Offline Reading Store ----------

export async function saveOfflinePost(post, fileBlob) {
  try {
    const db = await getDb();
    const record = {
      id: post.id,
      post: { ...post, isArchived: false },
      fileBlob,
      fileName: post.fileName || "attachment",
      mimeType: post.mimeType || fileBlob.type || "application/octet-stream",
      fileSize: fileBlob.size || post.fileSize || 0,
      savedAt: Date.now(),
    };
    await db.put(STORE_OFFLINE_POSTS, record);
    return record;
  } catch (error) {
    throw normalizeIdbError(error, "Failed to save file for offline reading.");
  }
}

export async function getOfflinePosts() {
  const db = await getDb();
  const items = await db.getAll(STORE_OFFLINE_POSTS);
  return items.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}

export async function getOfflinePost(postId) {
  if (!postId) return null;
  const db = await getDb();
  return (await db.get(STORE_OFFLINE_POSTS, postId)) || null;
}

export async function getOfflinePostIds() {
  const db = await getDb();
  const keys = await db.getAllKeys(STORE_OFFLINE_POSTS);
  return new Set(keys.map(String));
}

export async function removeOfflinePost(postId) {
  const db = await getDb();
  await db.delete(STORE_OFFLINE_POSTS, postId);
}

export async function clearOfflinePosts() {
  const db = await getDb();
  await db.clear(STORE_OFFLINE_POSTS);
}

export async function getOfflineStorageStats() {
  const items = await getOfflinePosts();
  const totalBytes = items.reduce(
    (sum, item) => sum + (item.fileSize || item.fileBlob?.size || 0),
    0
  );

  let quotaBytes = null;
  let usageBytes = null;
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      quotaBytes = estimate.quota ?? null;
      usageBytes = estimate.usage ?? null;
    } catch {
      // Ignore unsupported storage estimate
    }
  }

  return {
    count: items.length,
    totalBytes,
    quotaBytes,
    usageBytes,
  };
}

// ---------- Cached Feed & Post Detail ----------

export async function saveFeedCachePage(page, data) {
  if (page !== 1 && page !== 2) return;
  try {
    const db = await getDb();
    await db.put(STORE_FEED_CACHE, {
      key: `page_${page}`,
      posts: (data.posts || []).filter((p) => !p.isArchived),
      total: data.total ?? 0,
      page,
      hasMore: Boolean(data.hasMore),
      filterOptions: data.filterOptions || { courses: [], subjects: [], years: [] },
      cachedAt: Date.now(),
    });
  } catch {
    // Non-fatal if cache write hits storage limits
  }
}

export async function getCachedFeedPages() {
  try {
    const db = await getDb();
    const [p1, p2] = await Promise.all([
      db.get(STORE_FEED_CACHE, "page_1"),
      db.get(STORE_FEED_CACHE, "page_2"),
    ]);

    if (!p1 && !p2) return null;

    const merged = [];
    const seen = new Set();
    for (const item of [...(p1?.posts || []), ...(p2?.posts || [])]) {
      if (item?.isArchived || seen.has(item?.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }

    return {
      posts: merged,
      total: p2?.total ?? p1?.total ?? merged.length,
      page: p2 ? 2 : 1,
      hasMore: false,
      filterOptions: p1?.filterOptions || { courses: [], subjects: [], years: [] },
      cachedAt: p2?.cachedAt || p1?.cachedAt || null,
    };
  } catch {
    return null;
  }
}

export async function savePostDetailCache(post, comments) {
  if (!post || post.isArchived) return;
  try {
    const db = await getDb();
    await db.put(STORE_FEED_CACHE, {
      key: `post_${post.id}`,
      post,
      comments: comments || [],
      cachedAt: Date.now(),
    });
  } catch {
    // Non-fatal cache write error
  }
}

export async function getCachedPostDetail(postId) {
  try {
    const db = await getDb();
    const entry = await db.get(STORE_FEED_CACHE, `post_${postId}`);
    if (!entry || entry.post?.isArchived) return null;
    return entry;
  } catch {
    return null;
  }
}

export async function removePostFromCaches(postId) {
  try {
    const db = await getDb();
    await db.delete(STORE_FEED_CACHE, `post_${postId}`);
    for (const pageKey of ["page_1", "page_2"]) {
      const pageEntry = await db.get(STORE_FEED_CACHE, pageKey);
      if (pageEntry?.posts?.some((p) => p.id === postId)) {
        await db.put(STORE_FEED_CACHE, {
          ...pageEntry,
          posts: pageEntry.posts.filter((p) => p.id !== postId),
        });
      }
    }
  } catch {
    // Non-fatal
  }
}

// ---------- Upload Outbox Store ----------

export async function addOutboxItem(item) {
  try {
    const db = await getDb();
    const record = {
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      userId: String(item.userId),
      title: item.title,
      subject: item.subject,
      course: item.course,
      year: item.year,
      type: item.type,
      tags: item.tags || "",
      fileBlob: item.fileBlob,
      fileName: item.fileName,
      mimeType: item.mimeType,
      fileSize: item.fileSize,
      status: "pending",
      errorMessage: "",
      createdAt: Date.now(),
    };
    await db.put(STORE_OUTBOX, record);
    return record;
  } catch (error) {
    throw normalizeIdbError(
      error,
      "Failed to queue post in offline outbox."
    );
  }
}

export async function getOutboxItems(userId) {
  const db = await getDb();
  const all = await db.getAll(STORE_OUTBOX);
  return all
    .filter((item) => !userId || String(item.userId) === String(userId))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function updateOutboxItem(id, patch) {
  const db = await getDb();
  const existing = await db.get(STORE_OUTBOX, id);
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  await db.put(STORE_OUTBOX, updated);
  return updated;
}

export async function removeOutboxItem(id) {
  const db = await getDb();
  await db.delete(STORE_OUTBOX, id);
}
