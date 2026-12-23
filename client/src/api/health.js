export const API_URL =
  import.meta.env.VITE_API_URL?.replace(/\/+$/, "") ||
  "http://localhost:5000/api";

export const SERVER_ORIGIN = API_URL.replace(/\/api$/, "");

export class ApiUnreachableError extends Error {
  constructor(message) {
    super(message);
    this.name = "ApiUnreachableError";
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
 * Checks whether the backend API and MongoDB are reachable.
 */
export async function checkApiHealth() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(`${API_URL}/health`, {
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      return {
        reachable: true,
        healthy: false,
        message:
          data?.db === "disconnected"
            ? "API server is running, but MongoDB is disconnected. Check server/.env and MongoDB Atlas access."
            : `API returned status ${response.status}.`,
        data,
      };
    }

    return {
      reachable: true,
      healthy: true,
      message: "API and database are connected.",
      data,
    };
  } catch (error) {
    const isTimeout = error?.name === "AbortError";
    return {
      reachable: false,
      healthy: false,
      message: isTimeout
        ? `Request to CampusNotes API (${API_URL}) timed out. Please ensure the backend server is running.`
        : `Cannot reach the CampusNotes API at ${API_URL}. Please start the backend server and refresh.`,
      data: null,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
