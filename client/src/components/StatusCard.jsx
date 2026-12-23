import {
  FRIENDLY_GENERIC_MESSAGE,
  FRIENDLY_GENERIC_TITLE,
  FRIENDLY_NOT_FOUND_MESSAGE,
  FRIENDLY_NOT_FOUND_TITLE,
} from "../utils/errors.js";

/**
 * Friendly empty/error/404 card without exposing technical details to users.
 */
export default function StatusCard({
  error,
  onRetry,
  onGoFeed,
  secondaryAction = null,
  compact = false,
  asPage = false,
}) {
  if (!error) return null;

  const isObj = typeof error === "object";
  const isNotFound = Boolean(isObj && error.isNotFound);

  const title = isObj
    ? error.title ||
      (isNotFound ? FRIENDLY_NOT_FOUND_TITLE : FRIENDLY_GENERIC_TITLE)
    : FRIENDLY_GENERIC_TITLE;

  const message = isObj
    ? error.message ||
      (isNotFound ? FRIENDLY_NOT_FOUND_MESSAGE : FRIENDLY_GENERIC_MESSAGE)
    : error || FRIENDLY_GENERIC_MESSAGE;

  const Heading = asPage ? "h1" : "h2";

  return (
    <div
      className={`status-banner ${isNotFound ? "card" : "error"} ${compact ? "compact" : ""}`}
      role={isNotFound ? "region" : "alert"}
      aria-label={title}
    >
      <Heading className="status-title">{title}</Heading>
      <p className="status-text">{message}</p>

      <div className="profile-action-row" style={{ marginTop: "14px" }}>
        {isNotFound && onGoFeed ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onGoFeed}
          >
            Go to Feed
          </button>
        ) : onRetry ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onRetry}
          >
            Try again
          </button>
        ) : null}

        {!isNotFound && onGoFeed ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onGoFeed}
          >
            Go to Feed
          </button>
        ) : null}

        {secondaryAction}
      </div>
    </div>
  );
}
