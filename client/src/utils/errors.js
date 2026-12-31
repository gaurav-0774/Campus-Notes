export const FRIENDLY_OFFLINE_BANNER = "You're offline. Showing saved content.";
export const FRIENDLY_GENERIC_TITLE = "Something went wrong";
export const FRIENDLY_GENERIC_MESSAGE =
  "We're having trouble loading this right now. Please try again in a moment.";
export const FRIENDLY_NOT_FOUND_TITLE = "Page not found";
export const FRIENDLY_NOT_FOUND_MESSAGE =
  "This page or note doesn't exist or was removed.";
export const FRIENDLY_AUTH_MESSAGE = "Please log in to continue.";
export const FRIENDLY_FORBIDDEN_MESSAGE =
  "You don't have permission to do that.";

const TECHNICAL_PATTERNS =
  /(https?:\/\/|127\.0\.0\.1|localhost:\d+|:\d{2,5}\/|mongodb|mongoose|econn|enotfound|etimedout|cast to|objectid|validationerror|internal server error|api unreachable|api server|database|server\/\.env|\.env|jwt_secret|stack|typeerror|syntaxerror|referenceerror|failed to fetch|networkerror|load failed|aborterror|quotaexceeded|[a-z]:\\|\/src\/|\/routes\/|status\s+\d{3})/i;

/**
 * Logs technical error details to the browser console in development builds only.
 */
export function logDevError(context, error) {
  if (import.meta.env.DEV) {
    console.error(`[CampusNotes] ${context}:`, error);
  }
}

export function isTechnicalMessage(text) {
  if (!text || typeof text !== "string") return true;
  return TECHNICAL_PATTERNS.test(text);
}

/**
 * Maps any thrown error or API failure to a safe, plain-language user message.
 */
export function getFriendlyError(error, options = {}) {
  const { fallback = FRIENDLY_GENERIC_MESSAGE, isAuthForm = false } = options;

  const isOffline =
    typeof navigator !== "undefined" && navigator.onLine === false;

  const rawMessage =
    typeof error === "string"
      ? error.trim()
      : typeof error?.message === "string"
        ? error.message.trim()
        : "";

  if (isOffline && (error?.name === "ApiUnreachableError" || !error?.status)) {
    return "You're offline. Please check your internet connection and try again.";
  }

  const status = typeof error?.status === "number" ? error.status : null;

  if (
    error?.name === "ApiUnreachableError" ||
    (status !== null && status >= 500) ||
    status === 0
  ) {
    return FRIENDLY_GENERIC_MESSAGE;
  }

  if (status === 404 || error?.isNotFound) {
    return FRIENDLY_NOT_FOUND_MESSAGE;
  }

  if (status === 401) {
    if (isAuthForm && rawMessage === "Invalid email or password.") {
      return "Invalid email or password.";
    }
    return FRIENDLY_AUTH_MESSAGE;
  }

  if (status === 403) {
    if (/suspended/i.test(rawMessage)) {
      return "Your account has been suspended.";
    }
    return FRIENDLY_FORBIDDEN_MESSAGE;
  }

  if (status === 413) {
    return "The uploaded file or text is too large. Please try a smaller one.";
  }

  if (status === 429) {
    return "Too many attempts right now. Please wait a moment and try again.";
  }

  if (status === 400 || status === 409) {
    if (rawMessage && !isTechnicalMessage(rawMessage)) {
      return rawMessage;
    }
    return "Please check your details and try again.";
  }

  if (error?.name === "QuotaExceededError") {
    return "Offline storage is full. Remove some saved offline files to free space.";
  }

  if (rawMessage && !isTechnicalMessage(rawMessage) && error?.isFriendly) {
    return rawMessage;
  }

  return fallback;
}

/**
 * Returns structured friendly card copy and action intent for page/section errors.
 */
export function getFriendlyErrorMeta(error, options = {}) {
  if (!error) return null;

  if (typeof error === "object" && error.title && error.message && "isNotFound" in error) {
    return error;
  }

  const status = typeof error?.status === "number" ? error.status : null;
  const isNotFound = status === 404 || Boolean(error?.isNotFound);

  return {
    status,
    isNotFound,
    title: isNotFound ? FRIENDLY_NOT_FOUND_TITLE : FRIENDLY_GENERIC_TITLE,
    message: getFriendlyError(error, options),
  };
}
