import { FRIENDLY_GENERIC_MESSAGE, logDevError } from "../utils/errors.js";

const rawApiUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, "");

if (import.meta.env.PROD && !rawApiUrl) {
  console.error(
    "CampusNotes configuration error: VITE_API_URL is required in production builds."
  );
}

export const API_URL = import.meta.env.PROD
  ? rawApiUrl || ""
  : rawApiUrl || "http://localhost:5000/api";

export const SERVER_ORIGIN = API_URL ? API_URL.replace(/\/api$/, "") : "";
export const REQUEST_TIMEOUT_MS = 60000;

export class ApiUnreachableError extends Error {
  constructor(message = FRIENDLY_GENERIC_MESSAGE) {
    super(message);
    this.name = "ApiUnreachableError";
    this.isFriendly = true;
  }
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Fires a single silent GET /api/health request on app start to warm a sleeping backend.
 */
export function warmBackend() {
  if (!API_URL) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  fetch(`${API_URL}/health`, { signal: controller.signal })
    .catch((error) => {
      logDevError("Silent warmup health check", error);
    })
    .finally(() => {
      clearTimeout(timeoutId);
    });
}

/**
 * Checks whether the backend API service is available.
 */
export async function checkApiHealth() {
  if (!API_URL) {
    return {
      reachable: false,
      healthy: false,
      message: FRIENDLY_GENERIC_MESSAGE,
      data: null,
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_URL}/health`, {
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok || data?.status !== "ok") {
      logDevError("API health check unhealthy", {
        status: response.status,
        data,
      });
      return {
        reachable: true,
        healthy: false,
        message: FRIENDLY_GENERIC_MESSAGE,
        data,
      };
    }

    return {
      reachable: true,
      healthy: true,
      message: "ok",
      data,
    };
  } catch (error) {
    logDevError("API health check unreachable", error);
    return {
      reachable: false,
      healthy: false,
      message: FRIENDLY_GENERIC_MESSAGE,
      data: null,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
