import FeedList from "./FeedList.jsx";

export default function SavedPage({
  posts,
  loading,
  error,
  user,
  isOnline = true,
  offlineIds,
  offlineProgressMap,
  onRetry,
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
  onBackToFeed,
}) {
  return (
    <div className="profile-stack">
      <section className="card saved-header-card">
        <div>
          <h1 className="auth-title">Saved Posts</h1>
          <p className="muted">
            Bookmarked notes and question papers for quick access.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onBackToFeed}
        >
          Browse Feed
        </button>
      </section>

      <FeedList
        posts={posts}
        loading={loading}
        error={error}
        user={user}
        isOnline={isOnline}
        offlineIds={offlineIds}
        offlineProgressMap={offlineProgressMap}
        onRetry={onRetry}
        onOpenUser={onOpenUser}
        onOpenPost={onOpenPost}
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
        emptyTitle="No saved posts yet"
        emptyDescription="Tap the bookmark icon on any post in the feed to save it here."
        showEmptyCta={false}
      />
    </div>
  );
}
