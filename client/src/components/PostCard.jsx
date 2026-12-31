import { useEffect, useRef, useState } from "react";
import {
  downloadPostBlobWithProgress,
  getDownloadUrl,
  resolveFileUrl,
} from "../api/api.js";
import { getFriendlyError } from "../utils/errors.js";
import {
  isNativeApp,
  openUrlNatively,
  saveAndOpenBlobNatively,
} from "../utils/native.js";
import { formatRelativeTime } from "../utils/time.js";
import Avatar from "./Avatar.jsx";

function formatFileSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PostCard({
  post,
  currentUser,
  isOnline = true,
  isOfflineSaved = false,
  offlineProgress = null,
  onOpenUser,
  onOpenPost,
  onOpenComments,
  onLikePost,
  onSavePost,
  onSaveOffline,
  onRemoveOffline,
  onOpenOffline,
  onEditPost,
  onArchivePost,
  onDeletePost,
  onReportPost,
  showOwnerMenu = true,
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [nativeDownloading, setNativeDownloading] = useState(false);
  const menuRef = useRef(null);
  const nativeApp = isNativeApp();

  useEffect(() => {
    if (!menuOpen) return undefined;
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    function handleEscape(event) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen]);

  const fileUrl = resolveFileUrl(post.fileUrl);
  const downloadUrl = getDownloadUrl(post.id);
  const isImage = post.mimeType?.startsWith("image/");
  const isQuestionPaper = post.type === "Question Paper";

  const uploaderId = post.uploader?.id;
  const uploaderName = post.uploader?.name || "Unknown Student";
  const uploaderSub = [post.uploader?.course, post.uploader?.year]
    .filter(Boolean)
    .join(" · ");

  const isOwner =
    showOwnerMenu &&
    Boolean(
      currentUser?.id &&
        uploaderId &&
        String(currentUser.id) === String(uploaderId)
    );

  const canReport = Boolean(!isOwner && !post.isArchived && onReportPost);
  const showThreeDotMenu = isOwner || canReport;

  const tags =
    Array.isArray(post.tags) && post.tags.length > 0
      ? post.tags
      : [post.type, post.subject, post.course, post.year].filter(Boolean);

  const likesCount = post.likesCount ?? 0;
  const commentsCount = post.commentsCount ?? 0;
  const savesCount = post.savesCount ?? 0;
  const isDownloadingOffline = typeof offlineProgress === "number";
  const offlineDisabledTitle = "Unavailable while offline";

  function handleProfileClick() {
    if (!isOnline) return;
    if (uploaderId && onOpenUser) {
      onOpenUser(uploaderId);
    }
  }

  async function handleNativeView() {
    if (!isOnline || !fileUrl) return;
    try {
      await openUrlNatively(fileUrl);
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent("campusnotes:toast", {
          detail: { message: getFriendlyError(err), type: "error" },
        })
      );
    }
  }

  async function handleNativeDownload() {
    if (!isOnline || nativeDownloading) return;
    setNativeDownloading(true);
    try {
      const blob = await downloadPostBlobWithProgress(post);
      await saveAndOpenBlobNatively(blob, post.fileName, post.mimeType, {
        saveCopy: true,
        dialogTitle: "Open or save note",
      });
      window.dispatchEvent(
        new CustomEvent("campusnotes:toast", {
          detail: { message: "Saved to device.", type: "success" },
        })
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent("campusnotes:toast", {
          detail: { message: getFriendlyError(err), type: "error" },
        })
      );
    } finally {
      setNativeDownloading(false);
    }
  }

  return (
    <article className="post-card">
      <header className="post-header">
        <button
          type="button"
          className="post-author-btn"
          onClick={handleProfileClick}
          disabled={!uploaderId || !onOpenUser || !isOnline}
          title={!isOnline ? offlineDisabledTitle : `View ${uploaderName}'s profile`}
          aria-label={`View ${uploaderName}'s profile`}
        >
          <Avatar name={uploaderName} src={post.uploader?.avatar} size="md" />
          <div className="author-meta">
            <div className="author-name">{uploaderName}</div>
            <div className="author-sub">
              {uploaderSub ? `${uploaderSub} · ` : ""}
              {formatRelativeTime(post.createdAt)}
            </div>
          </div>
        </button>

        <div className="post-header-right">
          {post.isHidden ? (
            <span className="outbox-badge failed">Hidden</span>
          ) : null}

          <span
            className={`type-badge ${
              isQuestionPaper ? "badge-paper" : "badge-notes"
            }`}
          >
            {post.type}
          </span>

          {showThreeDotMenu ? (
            <div className="menu-wrapper" ref={menuRef}>
              <button
                type="button"
                className="icon-menu-btn"
                aria-label="Post options"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                disabled={!isOnline}
                title={!isOnline ? offlineDisabledTitle : "Post options"}
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="12" cy="19" r="2" />
                </svg>
              </button>

              {menuOpen && isOnline ? (
                <div className="post-menu-dropdown" role="menu">
                  {isOwner ? (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        className="post-menu-item"
                        onClick={() => {
                          setMenuOpen(false);
                          onEditPost?.(post);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="post-menu-item"
                        onClick={() => {
                          setMenuOpen(false);
                          onArchivePost?.(post);
                        }}
                      >
                        {post.isArchived ? "Unarchive" : "Archive"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="post-menu-item danger"
                        onClick={() => {
                          setMenuOpen(false);
                          onDeletePost?.(post);
                        }}
                      >
                        Delete
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      className="post-menu-item danger"
                      onClick={() => {
                        setMenuOpen(false);
                        onReportPost?.(post);
                      }}
                    >
                      Report
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <div className="post-media">
        {isImage && !imageFailed ? (
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="media-image-link"
            title={`View ${post.title}`}
            onClick={(e) => {
              if (!isOnline && isOfflineSaved && onOpenOffline) {
                e.preventDefault();
                onOpenOffline(post.id);
              } else if (nativeApp) {
                e.preventDefault();
                handleNativeView();
              }
            }}
          >
            <img
              src={fileUrl}
              alt={post.title}
              className="post-image"
              loading="lazy"
              onError={() => setImageFailed(true)}
            />
          </a>
        ) : (
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pdf-preview-box"
            onClick={(e) => {
              if (!isOnline && isOfflineSaved && onOpenOffline) {
                e.preventDefault();
                onOpenOffline(post.id);
              } else if (nativeApp) {
                e.preventDefault();
                handleNativeView();
              }
            }}
          >
            <div className="pdf-doc-badge">{isImage ? "IMG" : "PDF"}</div>
            <div className="pdf-doc-info">
              <div className="pdf-doc-name">{post.fileName}</div>
              <div className="pdf-doc-sub">
                {isImage ? "Image attachment" : "PDF document"}
                {post.fileSize ? ` · ${formatFileSize(post.fileSize)}` : ""}
              </div>
            </div>
          </a>
        )}
      </div>

      <div className="post-body">
        {onOpenPost && !post.isArchived ? (
          <h2 className="post-title">
            <button
              type="button"
              className="post-title-btn"
              onClick={() => onOpenPost(post.id)}
            >
              {post.title}
            </button>
          </h2>
        ) : (
          <h2 className="post-title">{post.title}</h2>
        )}

        <div className="tags-row" aria-label="Post tags">
          {tags.map((tag, index) => (
            <span key={`${tag}-${index}`} className="tag-pill">
              #{tag}
            </span>
          ))}
        </div>

        <div className="engagement-bar">
          <div className="engagement-left">
            <button
              type="button"
              className={`engage-btn like-btn ${post.isLiked ? "liked" : ""}`}
              aria-pressed={Boolean(post.isLiked)}
              aria-label={post.isLiked ? "Unlike post" : "Like post"}
              disabled={post.isArchived || !isOnline}
              title={
                post.isArchived
                  ? "Unarchive post to interact"
                  : !isOnline
                    ? offlineDisabledTitle
                    : "Like"
              }
              onClick={() => onLikePost?.(post)}
            >
              <svg
                viewBox="0 0 24 24"
                width="19"
                height="19"
                fill={post.isLiked ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
              <span>{likesCount}</span>
            </button>

            <button
              type="button"
              className="engage-btn"
              aria-label="Comments"
              disabled={post.isArchived || (!onOpenComments && !onOpenPost)}
              title={
                post.isArchived
                  ? "Unarchive post to view comments"
                  : "Comments"
              }
              onClick={() =>
                onOpenComments ? onOpenComments(post) : onOpenPost?.(post.id)
              }
            >
              <svg
                viewBox="0 0 24 24"
                width="19"
                height="19"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <span>{commentsCount}</span>
            </button>
          </div>

          <button
            type="button"
            className={`engage-btn save-btn ${post.isSaved ? "saved" : ""}`}
            aria-pressed={Boolean(post.isSaved)}
            aria-label={post.isSaved ? "Unsave post" : "Save post"}
            disabled={post.isArchived || !isOnline}
            title={
              post.isArchived
                ? "Unarchive post to save"
                : !isOnline
                  ? offlineDisabledTitle
                  : "Bookmark"
            }
            onClick={() => onSavePost?.(post)}
          >
            <svg
              viewBox="0 0 24 24"
              width="19"
              height="19"
              fill={post.isSaved ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
            </svg>
            <span>{savesCount}</span>
          </button>
        </div>

        {!post.isArchived && (onSaveOffline || isOfflineSaved) ? (
          <div className="offline-bar">
            {isDownloadingOffline ? (
              <div className="offline-progress-box">
                <div className="offline-progress-label">
                  <span>Saving offline...</span>
                  <span>{offlineProgress}%</span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${offlineProgress}%` }}
                  />
                </div>
              </div>
            ) : isOfflineSaved ? (
              <div className="offline-saved-row">
                <button
                  type="button"
                  className="offline-saved-pill"
                  onClick={() => onOpenOffline?.(post.id)}
                >
                  Saved offline · Open
                </button>
                <button
                  type="button"
                  className="offline-remove-link"
                  onClick={() => onRemoveOffline?.(post.id)}
                >
                  Remove
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm save-offline-btn"
                disabled={!isOnline}
                title={!isOnline ? offlineDisabledTitle : "Download file for offline reading"}
                onClick={() => onSaveOffline?.(post)}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                Save offline
              </button>
            )}
          </div>
        ) : null}

        <div className="post-actions">
          {!isOnline && isOfflineSaved && onOpenOffline ? (
            <button
              type="button"
              className="btn btn-primary action-btn"
              onClick={() => onOpenOffline(post.id)}
            >
              Open Offline
            </button>
          ) : (
            <>
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`btn btn-secondary action-btn ${!isOnline ? "disabled-link" : ""}`}
                aria-disabled={!isOnline}
                title={!isOnline ? offlineDisabledTitle : undefined}
                onClick={(e) => {
                  if (!isOnline) {
                    e.preventDefault();
                    return;
                  }
                  if (nativeApp) {
                    e.preventDefault();
                    handleNativeView();
                  }
                }}
              >
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                View
              </a>
              {nativeApp ? (
                <button
                  type="button"
                  className="btn btn-primary action-btn"
                  disabled={!isOnline || nativeDownloading}
                  title={!isOnline ? offlineDisabledTitle : undefined}
                  onClick={handleNativeDownload}
                >
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  {nativeDownloading ? "Saving..." : "Download"}
                </button>
              ) : (
                <a
                  href={downloadUrl}
                  download={post.fileName}
                  className={`btn btn-primary action-btn ${!isOnline ? "disabled-link" : ""}`}
                  aria-disabled={!isOnline}
                  title={!isOnline ? offlineDisabledTitle : undefined}
                  onClick={(e) => {
                    if (!isOnline) e.preventDefault();
                  }}
                >
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  Download
                </a>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}
