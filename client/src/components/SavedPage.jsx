import FeedList from "./FeedList.jsx";

export default function SavedPage({
  posts,
  loading,
  error,
  user,
  onRetry,
  onOpenUser,
  onOpenPost,
  onLikePost,
  onSavePost,
  onEditPost,
  onArchivePost,
  onDeletePost,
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
        onRetry={onRetry}
        onOpenUser={onOpenUser}
        onOpenPost={onOpenPost}
        onLikePost={onLikePost}
        onSavePost={onSavePost}
        onEditPost={onEditPost}
        onArchivePost={onArchivePost}
        onDeletePost={onDeletePost}
        emptyTitle="No saved posts yet"
        emptyDescription="Tap the bookmark icon on any post in the feed to save it here."
        showEmptyCta={false}
      />
    </div>
  );
}
