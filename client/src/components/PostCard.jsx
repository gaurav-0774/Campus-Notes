import { useEffect, useRef, useState } from "react";
import { getDownloadUrl, resolveFileUrl } from "../api/api.js";
import Avatar from "./Avatar.jsx";

function formatRelativeTime(isoDate) {
  if (!isoDate) return "";
  const diffSeconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000)
  );
  if (diffSeconds < 60) return "Just now";
  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(isoDate).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatFileSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PostCard({
  post,
  currentUser,
  onOpenUser,
  onEditPost,
  onArchivePost,
  onDeletePost,
  showOwnerMenu = true,
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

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
    Boolean(currentUser?.id && uploaderId && String(currentUser.id) === String(uploaderId));

  const tags =
    Array.isArray(post.tags) && post.tags.length > 0
      ? post.tags
      : [post.type, post.subject, post.course, post.year].filter(Boolean);

  function handleProfileClick() {
    if (uploaderId && onOpenUser) {
      onOpenUser(uploaderId);
    }
  }

  return (
    <article className="post-card">
      <header className="post-header">
        <button
          type="button"
          className="post-author-btn"
          onClick={handleProfileClick}
          disabled={!uploaderId || !onOpenUser}
          aria-label={`View ${uploaderName}'s profile`}
        >
          <Avatar
            name={uploaderName}
            src={post.uploader?.avatar}
            size="md"
          />
          <div className="author-meta">
            <div className="author-name">{uploaderName}</div>
            <div className="author-sub">
              {uploaderSub ? `${uploaderSub} · ` : ""}
              {formatRelativeTime(post.createdAt)}
            </div>
          </div>
        </button>

        <div className="post-header-right">
          <span
            className={`type-badge ${
              isQuestionPaper ? "badge-paper" : "badge-notes"
            }`}
          >
            {post.type}
          </span>

          {isOwner ? (
            <div className="menu-wrapper" ref={menuRef}>
              <button
                type="button"
                className="icon-menu-btn"
                aria-label="Post options"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="12" cy="19" r="2" />
                </svg>
              </button>

              {menuOpen ? (
                <div className="post-menu-dropdown" role="menu">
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
        <h2 className="post-title">{post.title}</h2>

        <div className="tags-row" aria-label="Post tags">
          {tags.map((tag, index) => (
            <span key={`${tag}-${index}`} className="tag-pill">
              #{tag}
            </span>
          ))}
        </div>

        <div className="post-actions">
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary action-btn"
          >
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            View
          </a>
          <a
            href={downloadUrl}
            download={post.fileName}
            className="btn btn-primary action-btn"
          >
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Download
          </a>
        </div>
      </div>
    </article>
  );
}
