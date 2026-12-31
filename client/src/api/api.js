import {
  FRIENDLY_GENERIC_MESSAGE,
  FRIENDLY_NOT_FOUND_MESSAGE,
  logDevError,
} from "../utils/errors.js";
import {
  API_URL,
  ApiError,
  ApiUnreachableError,
  REQUEST_TIMEOUT_MS,
  SERVER_ORIGIN,
} from "./health.js";

const TOKEN_KEY = "campusnotes_token";
const USER_KEY = "campusnotes_user";

export const GET_RETRY_DELAYS_MS = [2000, 5000, 10000];
export const WAKING_THRESHOLD_MS = 4000;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

const wakingRequestIds = new Set();
const wakingListeners = new Set();
const authExpiredListeners = new Set();
let nextRequestSeq = 0;

export function subscribeAuthExpired(listener) {
  authExpiredListeners.add(listener);
  return () => authExpiredListeners.delete(listener);
}

function emitAuthExpired(message) {
  for (const listener of authExpiredListeners) {
    listener(message);
  }
}

function emitWakingState() {
  const isWaking = wakingRequestIds.size > 0;
  for (const listener of wakingListeners) {
    listener(isWaking);
  }
}

/**
 * Subscribes to slow/waking backend request state (> 4s without completion).
 */
export function subscribeServerWaking(listener) {
  wakingListeners.add(listener);
  listener(wakingRequestIds.size > 0);
  return () => wakingListeners.delete(listener);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isOnlineDevice() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/**
 * Runs fetch with a 60s timeout per attempt, auto-retrying GET requests (2s, 5s, 10s)
 * on network failure, timeout, or 502/503/504, and emitting waking state after 4s.
 */
async function fetchWithTimeoutAndRetry(url, fetchOptions = {}, isGet = true) {
  const reqId = ++nextRequestSeq;
  const slowTimer = setTimeout(() => {
    wakingRequestIds.add(reqId);
    emitWakingState();
  }, WAKING_THRESHOLD_MS);

  const maxRetries = isGet ? GET_RETRY_DELAYS_MS.length : 0;
  let lastError = null;

  try {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        REQUEST_TIMEOUT_MS
      );

      try {
        const response = await fetch(url, {
          ...fetchOptions,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (
          isGet &&
          RETRYABLE_STATUSES.has(response.status) &&
          attempt < maxRetries &&
          isOnlineDevice()
        ) {
          logDevError(
            `Transient HTTP ${response.status}; retrying GET (${attempt + 1}/${maxRetries})`,
            url
          );
          await sleep(GET_RETRY_DELAYS_MS[attempt]);
          continue;
        }

        return response;
      } catch (error) {
        clearTimeout(timeoutId);
        lastError = error;

        if (isGet && attempt < maxRetries && isOnlineDevice()) {
          logDevError(
            `Network/timeout error; retrying GET (${attempt + 1}/${maxRetries})`,
            error
          );
          await sleep(GET_RETRY_DELAYS_MS[attempt]);
          continue;
        }

        throw error;
      }
    }

    throw lastError || new Error(FRIENDLY_GENERIC_MESSAGE);
  } finally {
    clearTimeout(slowTimer);
    if (wakingRequestIds.delete(reqId)) {
      emitWakingState();
    }
  }
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(USER_KEY);
  }
}

async function request(path, options = {}) {
  if (!API_URL) {
    throw new ApiUnreachableError(FRIENDLY_GENERIC_MESSAGE);
  }

  const method = String(options.method || "GET").toUpperCase();
  const isGet = method === "GET";

  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (
    !(options.body instanceof FormData) &&
    options.body &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  try {
    const response = await fetchWithTimeoutAndRetry(
      `${API_URL}${path}`,
      {
        ...options,
        method,
        headers,
      },
      isGet
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (response.status >= 500) {
        logDevError(`API ${response.status} on ${path}`, data);
      }
      if (
        response.status === 401 &&
        token &&
        !path.startsWith("/auth/login") &&
        !path.startsWith("/auth/signup")
      ) {
        setStoredToken("");
        setStoredUser(null);
        emitAuthExpired(data?.message || "Please log in to continue.");
      }
      throw new ApiError(
        data?.message || FRIENDLY_GENERIC_MESSAGE,
        response.status
      );
    }

    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    logDevError(`Network error on ${path}`, error);
    throw new ApiUnreachableError(FRIENDLY_GENERIC_MESSAGE);
  }
}

export function signupUser(payload) {
  return request("/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function loginUser(payload) {
  return request("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchCurrentUser() {
  return request("/auth/me");
}

export function fetchMyProfile() {
  return request("/users/me");
}

export function updateMyProfile(formData) {
  return request("/users/me", {
    method: "PUT",
    body: formData,
  });
}

export function changeMyPassword(payload) {
  return request("/users/me/password", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function fetchUserProfile(userId) {
  return request(`/users/${encodeURIComponent(userId)}`);
}

export function fetchSavedPosts() {
  return request("/users/me/saved");
}

export function fetchPosts(params = {}) {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.course?.trim()) qs.set("course", params.course.trim());
  if (params.year?.trim()) qs.set("year", params.year.trim());
  if (params.subject?.trim()) qs.set("subject", params.subject.trim());
  if (params.type?.trim()) qs.set("type", params.type.trim());
  if (params.sort?.trim()) qs.set("sort", params.sort.trim());
  if (params.page) qs.set("page", String(params.page));

  const query = qs.toString();
  return request(query ? `/posts?${query}` : "/posts");
}

export function fetchPostById(postId) {
  return request(`/posts/${encodeURIComponent(postId)}`);
}

export function fetchMyPosts(status = "active") {
  return request(`/posts/mine?status=${encodeURIComponent(status)}`);
}

export function createPost(formData) {
  return request("/posts", {
    method: "POST",
    body: formData,
  });
}

export function updatePost(postId, payload) {
  return request(`/posts/${encodeURIComponent(postId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function toggleArchivePost(postId) {
  return request(`/posts/${encodeURIComponent(postId)}/archive`, {
    method: "PATCH",
  });
}

export function deletePost(postId) {
  return request(`/posts/${encodeURIComponent(postId)}`, {
    method: "DELETE",
  });
}

export function toggleLikePost(postId) {
  return request(`/posts/${encodeURIComponent(postId)}/like`, {
    method: "POST",
  });
}

export function toggleSavePost(postId) {
  return request(`/posts/${encodeURIComponent(postId)}/save`, {
    method: "POST",
  });
}

export function reportPost(postId, payload) {
  return request(`/posts/${encodeURIComponent(postId)}/report`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchPostComments(postId) {
  return request(`/posts/${encodeURIComponent(postId)}/comments`);
}

export function addPostComment(postId, text) {
  return request(`/posts/${encodeURIComponent(postId)}/comments`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

export function reportComment(commentId, payload) {
  return request(`/comments/${encodeURIComponent(commentId)}/report`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteComment(commentId) {
  return request(`/comments/${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
}

// ---------- Stories Endpoints (never cached offline) ----------

export function fetchStoriesFeed() {
  return request("/stories/feed");
}

/**
 * Creates an image or text story. Uses XHR when onProgress is passed so image
 * uploads show real progress percentages.
 */
export function createStory(payload, { isFormData = false, onProgress } = {}) {
  if (!isFormData || !onProgress) {
    return request("/stories", {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload),
    });
  }

  if (!API_URL) {
    return Promise.reject(new ApiUnreachableError(FRIENDLY_GENERIC_MESSAGE));
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/stories`);
    xhr.timeout = REQUEST_TIMEOUT_MS;

    const token = getStoredToken();
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        data = {};
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve(data);
        return;
      }

      if (xhr.status === 401 && token) {
        setStoredToken("");
        setStoredUser(null);
        emitAuthExpired(data?.message || "Please log in to continue.");
      }

      reject(new ApiError(data?.message || FRIENDLY_GENERIC_MESSAGE, xhr.status));
    };

    xhr.onerror = () => {
      reject(new ApiUnreachableError(FRIENDLY_GENERIC_MESSAGE));
    };

    xhr.ontimeout = () => {
      reject(new ApiUnreachableError(FRIENDLY_GENERIC_MESSAGE));
    };

    xhr.send(payload);
  });
}

export function markStoryViewed(storyId) {
  return request(`/stories/${encodeURIComponent(storyId)}/view`, {
    method: "POST",
  });
}

export function fetchStoryViewers(storyId) {
  return request(`/stories/${encodeURIComponent(storyId)}/viewers`);
}

export function toggleLikeStory(storyId) {
  return request(`/stories/${encodeURIComponent(storyId)}/like`, {
    method: "POST",
  });
}

export function replyToStory(storyId, text) {
  return request(`/stories/${encodeURIComponent(storyId)}/reply`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

export function fetchStoryLikes(storyId) {
  return request(`/stories/${encodeURIComponent(storyId)}/likes`);
}

export function fetchStoryReplies(storyId) {
  return request(`/stories/${encodeURIComponent(storyId)}/replies`);
}

export function deleteStoryReply(replyId) {
  return request(`/stories/replies/${encodeURIComponent(replyId)}`, {
    method: "DELETE",
  });
}

export function reportStoryReply(replyId, payload) {
  return request(`/stories/replies/${encodeURIComponent(replyId)}/report`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteStory(storyId) {
  return request(`/stories/${encodeURIComponent(storyId)}`, {
    method: "DELETE",
  });
}

export function reportStory(storyId, payload) {
  return request(`/stories/${encodeURIComponent(storyId)}/report`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ---------- Admin Endpoints ----------

export function fetchAdminStats() {
  return request("/admin/stats");
}

export function fetchAdminReports() {
  return request("/admin/reports");
}

export function actOnAdminReport(reportId, action) {
  return request(`/admin/reports/${encodeURIComponent(reportId)}`, {
    method: "PATCH",
    body: JSON.stringify({ action }),
  });
}

export function fetchAdminPosts(search = "") {
  const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
  return request(`/admin/posts${qs}`);
}

export function toggleHideAdminPost(postId) {
  return request(`/admin/posts/${encodeURIComponent(postId)}/hide`, {
    method: "PATCH",
  });
}

export function deleteAdminPost(postId) {
  return request(`/admin/posts/${encodeURIComponent(postId)}`, {
    method: "DELETE",
  });
}

export function deleteAdminComment(commentId) {
  return request(`/admin/comments/${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
}

export function fetchAdminUsers(search = "") {
  const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
  return request(`/admin/users${qs}`);
}

export function toggleBanAdminUser(userId) {
  return request(`/admin/users/${encodeURIComponent(userId)}/ban`, {
    method: "PATCH",
  });
}

export function toggleRoleAdminUser(userId) {
  return request(`/admin/users/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
  });
}

export function deleteAdminUser(userId) {
  return request(`/admin/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });
}

export function fetchAdminStories() {
  return request("/admin/stories");
}

export function toggleHideAdminStory(storyId) {
  return request(`/admin/stories/${encodeURIComponent(storyId)}/hide`, {
    method: "PATCH",
  });
}

export function deleteAdminStory(storyId) {
  return request(`/admin/stories/${encodeURIComponent(storyId)}`, {
    method: "DELETE",
  });
}

export function resolveFileUrl(fileUrl) {
  if (!fileUrl) return "";
  if (/^https?:\/\//i.test(fileUrl)) return fileUrl;
  if (!SERVER_ORIGIN) return fileUrl;
  return `${SERVER_ORIGIN}${fileUrl.startsWith("/") ? "" : "/"}${fileUrl}`;
}

export function getDownloadUrl(postId) {
  return `${API_URL}/posts/${postId}/download`;
}

/**
 * Downloads a post attachment as a Blob while reporting progress (0..100).
 */
export async function downloadPostBlobWithProgress(post, onProgress) {
  if (!API_URL) {
    throw new ApiUnreachableError(FRIENDLY_GENERIC_MESSAGE);
  }

  try {
    const response = await fetchWithTimeoutAndRetry(
      getDownloadUrl(post.id),
      { method: "GET" },
      true
    );
    if (!response.ok) {
      logDevError(`Offline download failed (${response.status})`, post.id);
      throw new ApiError(
        response.status === 404
          ? FRIENDLY_NOT_FOUND_MESSAGE
          : FRIENDLY_GENERIC_MESSAGE,
        response.status
      );
    }

    const contentLength =
      Number(response.headers.get("content-length")) || post.fileSize || 0;
    const mimeType =
      post.mimeType ||
      response.headers.get("content-type") ||
      "application/octet-stream";

    if (!response.body?.getReader) {
      const blob = await response.blob();
      onProgress?.(100);
      return blob;
    }

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (contentLength > 0) {
        onProgress?.(Math.min(99, Math.round((received / contentLength) * 100)));
      }
    }

    onProgress?.(100);
    return new Blob(chunks, { type: mimeType });
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    logDevError("Offline download network error", error);
    throw new ApiUnreachableError(FRIENDLY_GENERIC_MESSAGE);
  }
}
