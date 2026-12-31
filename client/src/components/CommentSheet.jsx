import { useCallback, useEffect, useRef, useState } from "react";
import { getFriendlyError, logDevError } from "../utils/errors.js";
import { formatRelativeTime } from "../utils/time.js";
import Avatar from "./Avatar.jsx";

const CLOSE_ANIMATION_MS = 250;
const SWIPE_CLOSE_THRESHOLD_PX = 80;

function CommentSkeleton() {
  return (
    <div className="comments-list sheet-comments-list" aria-busy="true" aria-label="Loading comments">
      {[0, 1, 2].map((idx) => (
        <div key={idx} className="comment-skeleton-item">
          <div className="skeleton skeleton-avatar comment-skeleton-avatar" />
          <div className="comment-skeleton-lines">
            <div className="skeleton skeleton-line short" />
            <div className="skeleton skeleton-line" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function CommentSheet({
  post,
  comments,
  loading,
  error,
  currentUser,
  isOnline = true,
  modalOpenAbove = false,
  onClose,
  onRetry,
  onOpenUser,
  onReportComment,
  onAddComment,
  onDeleteComment,
  onRequireLogin,
}) {
  const [renderedPost, setRenderedPost] = useState(post);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [viewportHeight, setViewportHeight] = useState(() =>
    typeof window !== "undefined"
      ? window.visualViewport?.height || window.innerHeight
      : 0
  );

  const dragStartYRef = useRef(0);
  const isDraggingRef = useRef(false);
  const activePointerIdRef = useRef(null);
  const closeTimerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (post) {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setRenderedPost(post);
      setClosing(false);
      setDragY(0);
      isDraggingRef.current = false;
      setIsDragging(false);
      setCommentError("");
      setCommentText("");
    } else if (renderedPost) {
      setClosing(true);
      closeTimerRef.current = setTimeout(() => {
        setRenderedPost(null);
        setClosing(false);
        setDragY(0);
        closeTimerRef.current = null;
      }, CLOSE_ANIMATION_MS);
    }
    // Intentionally omit renderedPost from deps to animate cleanly on close
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const requestClose = useCallback(() => {
    if (closing || !renderedPost) return;
    setClosing(true);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setRenderedPost(null);
      setClosing(false);
      setDragY(0);
      closeTimerRef.current = null;
      onClose?.();
    }, CLOSE_ANIMATION_MS);
  }, [closing, onClose, renderedPost]);

  // Keep body scroll locked while sheet is visible and adapt height above mobile keyboard
  useEffect(() => {
    if (!renderedPost) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function updateViewportHeight() {
      const nextHeight =
        window.visualViewport?.height || window.innerHeight || 0;
      setViewportHeight(nextHeight);
    }
    updateViewportHeight();

    window.visualViewport?.addEventListener("resize", updateViewportHeight);
    window.addEventListener("resize", updateViewportHeight);

    function handleKeyDown(event) {
      if (event.key === "Escape" && !modalOpenAbove) {
        requestClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.visualViewport?.removeEventListener("resize", updateViewportHeight);
      window.removeEventListener("resize", updateViewportHeight);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [modalOpenAbove, renderedPost, requestClose]);

  if (!renderedPost) return null;

  const activePost = post || renderedPost;
  const totalCount = loading
    ? activePost.commentsCount ?? comments.length
    : comments.length;

  const isPostOwner = Boolean(
    currentUser?.id &&
      activePost.uploader?.id &&
      String(currentUser.id) === String(activePost.uploader.id)
  );

  function handlePointerDown(event) {
    if (event.target.closest("button")) return;
    activePointerIdRef.current = event.pointerId;
    dragStartYRef.current = event.clientY;
    isDraggingRef.current = true;
    setIsDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support
    }
  }

  function handlePointerMove(event) {
    if (!isDraggingRef.current || activePointerIdRef.current !== event.pointerId) return;
    const delta = Math.max(0, event.clientY - dragStartYRef.current);
    setDragY(delta);
  }

  function handlePointerEnd(event) {
    if (!isDraggingRef.current || activePointerIdRef.current !== event.pointerId) return;
    const finalDelta = Math.max(0, event.clientY - dragStartYRef.current);
    isDraggingRef.current = false;
    setIsDragging(false);
    activePointerIdRef.current = null;

    if (finalDelta >= SWIPE_CLOSE_THRESHOLD_PX) {
      requestClose();
    } else {
      setDragY(0);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!isOnline || submitting) return;
    setCommentError("");

    const trimmed = commentText.trim();
    if (!trimmed) {
      setCommentError("Please enter a comment.");
      return;
    }
    if (trimmed.length > 300) {
      setCommentError("Comment cannot exceed 300 characters.");
      return;
    }

    setSubmitting(true);
    try {
      await onAddComment(activePost.id, trimmed);
      setCommentText("");
    } catch (err) {
      logDevError("Add comment", err);
      setCommentError(getFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(comment) {
    if (!isOnline) return;
    setDeletingId(comment.id);
    try {
      await onDeleteComment(comment);
    } finally {
      setDeletingId("");
    }
  }

  const sheetMaxHeight =
    viewportHeight > 0 ? `${Math.max(260, Math.round(viewportHeight - 14))}px` : "92dvh";
  const sheetTargetHeight =
    viewportHeight > 0
      ? `${Math.max(260, Math.min(Math.round(viewportHeight * 0.7), Math.round(viewportHeight - 14)))}px`
      : "70dvh";

  const sheetInlineStyle = {
    height: sheetTargetHeight,
    maxHeight: sheetMaxHeight,
    ...(isDragging || dragY > 0
      ? {
          transform: closing ? "translateY(100%)" : `translateY(${dragY}px)`,
          transition: isDragging ? "none" : "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)",
        }
      : {}),
  };

  return (
    <div
      className={`comment-sheet-backdrop ${closing ? "closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Comments (${totalCount})`}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          requestClose();
        }
      }}
    >
      <section
        className={`comment-sheet ${closing ? "closing" : ""}`}
        style={sheetInlineStyle}
      >
        <div
          className="comment-sheet-drag-zone"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
        >
          <div className="sheet-drag-handle" aria-hidden="true" />
          <header className="comment-sheet-header">
            <h2 className="comment-sheet-title">Comments ({totalCount})</h2>
            <button
              type="button"
              className="sheet-close-btn"
              onClick={requestClose}
              aria-label="Close comments"
            >
              ×
            </button>
          </header>
        </div>

        <div className="comment-sheet-body">
          {loading ? (
            <CommentSkeleton />
          ) : error ? (
            <div className="sheet-status-wrap">
              <p className="status-title">{error.title || "Something went wrong"}</p>
              <p className="muted status-text">
                {error.message ||
                  "We're having trouble loading comments right now."}
              </p>
              {onRetry ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: "12px" }}
                  onClick={onRetry}
                >
                  Try again
                </button>
              ) : null}
            </div>
          ) : comments.length === 0 ? (
            <div className="sheet-empty-state">
              <p className="muted">No comments yet</p>
            </div>
          ) : (
            <div className="comments-list sheet-comments-list">
              {comments.map((comment) => {
                const authorId = comment.author?.id;
                const authorName = comment.author?.name || "Unknown Student";
                const isCommentAuthor = Boolean(
                  currentUser?.id &&
                    authorId &&
                    String(currentUser.id) === String(authorId)
                );
                const canDelete = isCommentAuthor || isPostOwner;

                return (
                  <article key={comment.id} className="comment-item">
                    <div className="comment-header">
                      <button
                        type="button"
                        className="comment-author-btn"
                        onClick={() => {
                          if (!isOnline || !authorId || !onOpenUser) return;
                          onOpenUser(authorId);
                        }}
                        disabled={!authorId || !onOpenUser || !isOnline}
                      >
                        <Avatar
                          name={authorName}
                          src={comment.author?.avatar}
                          size="sm"
                        />
                        <span className="comment-author-name">{authorName}</span>
                      </button>

                      <div className="comment-meta-right">
                        <span className="comment-time">
                          {formatRelativeTime(comment.createdAt)}
                        </span>
                        {!isCommentAuthor && onReportComment ? (
                          <button
                            type="button"
                            className="comment-report-btn"
                            onClick={() => onReportComment(comment)}
                            disabled={!isOnline}
                            title={
                              !isOnline
                                ? "Unavailable while offline"
                                : "Report comment"
                            }
                          >
                            Report
                          </button>
                        ) : null}
                        {canDelete ? (
                          <button
                            type="button"
                            className="comment-delete-btn"
                            onClick={() => handleDelete(comment)}
                            disabled={deletingId === comment.id || !isOnline}
                            title={
                              !isOnline
                                ? "Unavailable while offline"
                                : "Delete comment"
                            }
                            aria-label="Delete comment"
                          >
                            {deletingId === comment.id ? "..." : "Delete"}
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <p className="comment-text">{comment.text}</p>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <footer className="comment-sheet-footer">
          {!isOnline ? (
            <p className="muted sheet-footer-note">
              Commenting is unavailable while offline.
            </p>
          ) : currentUser ? (
            <form className="comment-sheet-form" onSubmit={handleSubmit} noValidate>
              {commentError ? (
                <p className="sheet-comment-error" role="alert">
                  {commentError}
                </p>
              ) : null}
              <div className="comment-sheet-input-row">
                <div className="comment-sheet-field">
                  <input
                    ref={inputRef}
                    type="text"
                    maxLength={300}
                    placeholder="Write a comment..."
                    aria-label="Write a comment"
                    value={commentText}
                    onChange={(event) => {
                      setCommentText(event.target.value);
                      if (commentError) setCommentError("");
                    }}
                    className="comment-sheet-input"
                  />
                  {commentText.length > 220 ? (
                    <span className="comment-char-count">
                      {commentText.length}/300
                    </span>
                  ) : null}
                </div>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm comment-send-btn"
                  disabled={submitting || !commentText.trim()}
                >
                  {submitting ? "..." : "Post"}
                </button>
              </div>
            </form>
          ) : (
            <div className="sheet-login-row">
              <span className="muted">Log in to join the conversation.</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onRequireLogin}
              >
                Log in
              </button>
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}
