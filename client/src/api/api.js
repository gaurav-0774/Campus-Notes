import {
  API_URL,
  ApiError,
  ApiUnreachableError,
  SERVER_ORIGIN,
} from "./health.js";

const TOKEN_KEY = "campusnotes_token";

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

async function request(path, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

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
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new ApiError(
        data?.message || `Request failed with status ${response.status}.`,
        response.status
      );
    }

    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    const isTimeout = error?.name === "AbortError";
    throw new ApiUnreachableError(
      isTimeout
        ? `Request timed out while contacting ${API_URL}.`
        : `CampusNotes API at ${API_URL} is unreachable. Please check that the server is running.`
    );
  } finally {
    clearTimeout(timeoutId);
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

export function fetchPosts() {
  return request("/posts");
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

export function resolveFileUrl(fileUrl) {
  if (!fileUrl) return "";
  if (/^https?:\/\//i.test(fileUrl)) return fileUrl;
  return `${SERVER_ORIGIN}${fileUrl.startsWith("/") ? "" : "/"}${fileUrl}`;
}

export function getDownloadUrl(postId) {
  return `${API_URL}/posts/${postId}/download`;
}
