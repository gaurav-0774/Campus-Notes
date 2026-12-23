import { useEffect, useState } from "react";
import { getFriendlyError, logDevError } from "../utils/errors.js";
import { isNativeApp, saveAndOpenBlobNatively } from "../utils/native.js";
import { formatRelativeTime } from "../utils/time.js";
import Avatar from "./Avatar.jsx";
import { FeedSkeleton } from "./FeedList.jsx";
import PostCard from "./PostCard.jsx";
import StatusCard from "./StatusCard.jsx";

export default function PostDetailPage({
  post,
  comments,
  loading,
  error,
  currentUser,
  isOnline = true,
  isOfflineSaved = false,
  offlineProgress = null,
  offlineRecord = null,
  onBack,
  onRetry,
  onOpenUser,
  onLikePost,
  onSavePost,
  onSaveOffline,
  onRemoveOffline,
  onOpenOffline,
  onEditPost,
  onArchivePost,
  onDeletePost,
  onReportPost,
  onReportComment,
  onAddComment,
  onDeleteComment,
  onRequireLogin,
}) {
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [offlineBlobUrl, setOfflineBlobUrl] = useState("");

  useEffect(() => {
    if (!offlineRecord?.fileBlob) {
      setOfflineBlobUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(offlineRecord.fileBlob);
    setOfflineBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [offlineRecord]);

  if (loading) {
    return (
      <div className="profile-stack">
        <div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            ← Back
          </button>
        </div>
        <FeedSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <StatusCard
        error={error}
        onRetry={onRetry}
        onGoFeed={onBack}
        asPage
      />
    );
  }

  if (!post) {
    return null;
  }

  const isPostOwner = Boolean(
    currentUser?.id &&
      post.uploader?.id &&
      String(currentUser.id) === String(post.uploader.id)
  );

  async function handleCommentSubmit(event) {
    event.preventDefault();
    if (!isOnline) return;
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
      await onAddComment(post.id, trimmed);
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

  return (
    <div className="profile-stack">
      <div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          ← Back
        </button>
      </div>

      <PostCard
        post={post}
        currentUser={currentUser}
        isOnline={isOnline}
        isOfflineSaved={isOfflineSaved}
        offlineProgress={offlineProgress}
        onOpenUser={onOpenUser}
        onLikePost={onLikePost}
        onSavePost={onSavePost}
        onSaveOffline={onSaveOffline}
        onRemoveOffline={onRemoveOffline}
        onOpenOffline={onOpenOffline}
        onEditPost={onEditPost}
        onArchivePost={onArchivePost}
        onDeletePost={onDeletePost}
        onReportPost={onReportPost}
      />

      {offlineBlobUrl ? (
        <section className="card offline-viewer-card" aria-label="Offline preview">
          <h2 className="section-subtitle">Offline Copy</h2>
          {offlineRecord.mimeType?.startsWith("image/") ? (
            <div className="offline-image-wrap">
              <img
                src={offlineBlobUrl}
                alt={post.title}
                className="offline-viewer-image"
              />
            </div>
          ) : isNativeApp() ? (
            <div className="offline-pdf-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  try {
                    await saveAndOpenBlobNatively(
                      offlineRecord.fileBlob,
                      offlineRecord.fileName || post.fileName,
                      offlineRecord.mimeType || post.mimeType
                    );
                  } catch (err) {
                    window.dispatchEvent(
                      new CustomEvent("campusnotes:toast", {
                        detail: { message: getFriendlyError(err), type: "error" },
                      })
                    );
                  }
                }}
              >
                Open PDF
              </button>
            </div>
          ) : (
            <iframe
              src={offlineBlobUrl}
              title={post.title}
              className="offline-pdf-frame"
            />
          )}
        </section>
      ) : null}

      <section className="card" aria-label="Comments">
        <h2 className="section-subtitle">Comments ({comments.length})</h2>

        {!isOnline ? (
          <div className="info-banner">
            Commenting is unavailable while offline.
          </div>
        ) : currentUser ? (
          <form className="form" onSubmit={handleCommentSubmit} noValidate>
            {commentError ? (
              <div className="status-banner error compact" role="alert">
                <p className="status-text">{commentError}</p>
              </div>
            ) : null}

            <div className="field">
              <div className="label-between">
                <label htmlFor="comment-input">Add a comment</label>
                <span className="muted">{commentText.length}/300</span>
              </div>
              <textarea
                id="comment-input"
                rows={2}
                maxLength={300}
                placeholder="Ask a question or thank the uploader..."
                value={commentText}
                onChange={(e) => {
                  setCommentText(e.target.value);
                  if (commentError) setCommentError("");
                }}
              />
            </div>

            <div className="comment-submit-row">
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={submitting}
              >
                {submitting ? "Posting..." : "Post Comment"}
              </button>
            </div>
          </form>
        ) : (
          <div className="info-banner comment-login-prompt">
            <span>Log in to join the discussion on this note.</span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onRequireLogin}
            >
              Log in
            </button>
          </div>
        )}

        <div className="comments-list">
          {comments.length === 0 ? (
            <p className="muted empty-comments-text">
              No comments yet. Be the first to comment!
            </p>
          ) : (
            comments.map((comment) => {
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
                      onClick={() => isOnline && authorId && onOpenUser?.(authorId)}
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
                          title={!isOnline ? "Unavailable while offline" : "Report comment"}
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
                          title={!isOnline ? "Unavailable while offline" : "Delete comment"}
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
            })
          )}
        </div>
      </section>
    </div>
  );
}
