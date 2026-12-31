import { useEffect, useState } from "react";
import { getFriendlyError } from "../utils/errors.js";
import { isNativeApp, saveAndOpenBlobNatively } from "../utils/native.js";
import ConfirmModal from "./ConfirmModal.jsx";

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function OfflinePage({
  items,
  stats,
  loading,
  selectedPostId,
  onSelectPost,
  onRemoveItem,
  onClearAll,
  onBackToFeed,
}) {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [viewerUrl, setViewerUrl] = useState("");

  const activeItem =
    items.find((entry) => entry.id === selectedPostId) || null;

  useEffect(() => {
    if (!activeItem?.fileBlob) {
      setViewerUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(activeItem.fileBlob);
    setViewerUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [activeItem]);

  async function handleClearAllConfirm() {
    setClearing(true);
    try {
      await onClearAll();
      setConfirmClearOpen(false);
    } finally {
      setClearing(false);
    }
  }

  const isImage = activeItem?.mimeType?.startsWith("image/");
  const nativeApp = isNativeApp();

  async function handleOpenNativeOffline(saveCopy = false) {
    if (!activeItem?.fileBlob) return;
    try {
      await saveAndOpenBlobNatively(
        activeItem.fileBlob,
        activeItem.fileName,
        activeItem.mimeType,
        {
          saveCopy,
          dialogTitle: saveCopy ? "Save file" : "Open file",
        }
      );
      if (saveCopy) {
        window.dispatchEvent(
          new CustomEvent("campusnotes:toast", {
            detail: { message: "File saved to device.", type: "success" },
          })
        );
      }
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent("campusnotes:toast", {
          detail: { message: getFriendlyError(err), type: "error" },
        })
      );
    }
  }

  return (
    <div className="profile-stack">
      <section className="card saved-header-card">
        <div>
          <h1 className="auth-title">Offline Library</h1>
          <p className="muted">
            {stats.count} {stats.count === 1 ? "file" : "files"} ·{" "}
            {formatBytes(stats.totalBytes)} used
            {stats.quotaBytes
              ? ` (of ${formatBytes(stats.quotaBytes)} browser quota)`
              : ""}
          </p>
        </div>

        <div className="profile-action-row">
          {items.length > 0 ? (
            <button
              type="button"
              className="btn btn-ghost-danger btn-sm"
              onClick={() => setConfirmClearOpen(true)}
            >
              Clear all offline files
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onBackToFeed}
            >
              Browse Feed
            </button>
          )}
        </div>
      </section>

      {activeItem && viewerUrl ? (
        <section className="card offline-viewer-card" aria-label="Offline file viewer">
          <div className="section-head" style={{ marginBottom: "12px" }}>
            <div>
              <h2 className="section-subtitle" style={{ marginBottom: "2px" }}>
                {activeItem.post?.title || activeItem.fileName}
              </h2>
              <p className="muted">
                {activeItem.fileName} · {formatBytes(activeItem.fileSize)} · Stored in IndexedDB
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onSelectPost("")}
            >
              Close Viewer
            </button>
          </div>

          {isImage ? (
            <div className="offline-image-wrap">
              <img
                src={viewerUrl}
                alt={activeItem.post?.title || activeItem.fileName}
                className="offline-viewer-image"
              />
              {nativeApp ? (
                <div className="offline-pdf-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleOpenNativeOffline(false)}
                  >
                    Open / Share
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleOpenNativeOffline(true)}
                  >
                    Save Copy
                  </button>
                </div>
              ) : null}
            </div>
          ) : nativeApp ? (
            <div className="offline-pdf-wrap">
              <div className="offline-pdf-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleOpenNativeOffline(false)}
                >
                  Open PDF
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleOpenNativeOffline(true)}
                >
                  Save Copy
                </button>
              </div>
            </div>
          ) : (
            <div className="offline-pdf-wrap">
              <iframe
                src={viewerUrl}
                title={activeItem.post?.title || activeItem.fileName}
                className="offline-pdf-frame"
              />
              <div className="offline-pdf-actions">
                <a
                  href={viewerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  Open PDF in New Tab
                </a>
                <a
                  href={viewerUrl}
                  download={activeItem.fileName}
                  className="btn btn-primary btn-sm"
                >
                  Save Copy
                </a>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {loading ? (
        <div className="card loading-panel">
          <div className="spinner" aria-hidden="true" />
          <p className="muted">Loading offline library...</p>
        </div>
      ) : items.length === 0 ? (
        <section className="card empty-state">
          <div className="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </div>
          <h2 className="empty-title">No offline files saved yet</h2>
          <p className="muted">
            Tap &quot;Save offline&quot; on any note or question paper to view
            it without an internet connection.
          </p>
        </section>
      ) : (
        <div className="feed-list">
          {items.map((item) => {
            const post = item.post || {};
            const isSelected = selectedPostId === item.id;
            return (
              <article key={item.id} className="card offline-item-card">
                <div className="offline-item-top">
                  <div className="pdf-pill-icon">
                    {item.mimeType?.startsWith("image/") ? "IMG" : "PDF"}
                  </div>
                  <div className="offline-item-meta">
                    <h2 className="offline-item-title">{post.title || item.fileName}</h2>
                    <div className="muted">
                      {post.uploader?.name ? `${post.uploader.name} · ` : ""}
                      {formatBytes(item.fileSize)}
                    </div>
                  </div>
                  <span className="type-badge badge-notes">
                    {post.type || "Offline"}
                  </span>
                </div>

                {Array.isArray(post.tags) && post.tags.length > 0 ? (
                  <div className="tags-row" style={{ marginTop: "10px", marginBottom: "10px" }}>
                    {post.tags.map((tag, idx) => (
                      <span key={`${tag}-${idx}`} className="tag-pill">
                        #{tag}
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="post-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm action-btn"
                    onClick={() => onSelectPost(isSelected ? "" : item.id)}
                  >
                    {isSelected ? "Hide Viewer" : "Open Offline"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost-danger btn-sm action-btn"
                    onClick={() => onRemoveItem(item.id)}
                  >
                    Remove
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={confirmClearOpen}
        title="Clear all offline files?"
        message="This will remove all locally stored PDFs and images from offline storage."
        confirmLabel="Clear all"
        danger
        loading={clearing}
        onConfirm={handleClearAllConfirm}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
