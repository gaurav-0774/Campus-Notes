import { useEffect, useState } from "react";
import { getFriendlyError } from "../utils/errors.js";
import { isNativeApp, saveAndOpenBlobNatively } from "../utils/native.js";
import { FeedSkeleton } from "./FeedList.jsx";
import PostCard from "./PostCard.jsx";
import StatusCard from "./StatusCard.jsx";

export default function PostDetailPage({
  post,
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
}) {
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
        onOpenComments={onOpenComments}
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
    </div>
  );
}
