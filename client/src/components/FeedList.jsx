import PostCard from "./PostCard.jsx";

export function FeedSkeleton() {
  return (
    <div className="feed-list" aria-busy="true" aria-label="Loading posts">
      {[1, 2].map((item) => (
        <div key={item} className="post-card skeleton-card">
          <div className="post-header">
            <div className="post-author">
              <div className="skeleton skeleton-avatar" />
              <div className="skeleton-lines">
                <div className="skeleton skeleton-line short" />
                <div className="skeleton skeleton-line shorter" />
              </div>
            </div>
          </div>
          <div className="skeleton skeleton-media" />
          <div className="post-body">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function FeedList({
  posts,
  loading,
  error,
  user,
  isOnline = true,
  offlineIds,
  offlineProgressMap,
  onRetry,
  onGoUpload,
  onGoAuth,
  onOpenUser,
  onOpenPost,
  onLikePost,
  onSavePost,
  onSaveOffline,
  onRemoveOffline,
  onOpenOffline,
  onEditPost,
  onArchivePost,
  onDeletePost,
  onReportPost,
  hasActiveFilters = false,
  onClearFilters,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  emptyTitle = "No posts yet",
  emptyDescription = "Be the first student in your college to share lecture notes or past question papers.",
  showEmptyCta = true,
}) {
  if (loading) {
    return <FeedSkeleton />;
  }

  if (error) {
    return (
      <div className="status-banner error" role="alert">
        <h2 className="status-title">Could not load feed</h2>
        <p className="status-text">{error}</p>
        <div style={{ marginTop: "12px" }}>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!posts.length) {
    if (hasActiveFilters) {
      return (
        <section className="card empty-state">
          <div className="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
          <h2 className="empty-title">No notes found, try different filters</h2>
          <p className="muted">
            No matching notes or question papers matched your current search or
            filters.
          </p>
          {onClearFilters ? (
            <div className="empty-cta">
              <button
                type="button"
                className="btn btn-primary"
                onClick={onClearFilters}
              >
                Clear all filters
              </button>
            </div>
          ) : null}
        </section>
      );
    }

    return (
      <section className="card empty-state">
        <div className="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
        </div>
        <h2 className="empty-title">{emptyTitle}</h2>
        <p className="muted">{emptyDescription}</p>
        {showEmptyCta ? (
          <div className="empty-cta">
            {user ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onGoUpload}
              >
                Upload First Note
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onGoAuth}
              >
                Sign Up to Share Notes
              </button>
            )}
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <div className="feed-list">
      {posts.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          currentUser={user}
          isOnline={isOnline}
          isOfflineSaved={Boolean(offlineIds?.has(String(post.id)))}
          offlineProgress={offlineProgressMap?.[post.id] ?? null}
          onOpenUser={onOpenUser}
          onOpenPost={onOpenPost}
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
      ))}

      {hasMore && onLoadMore ? (
        <div className="load-more-wrap">
          <button
            type="button"
            className="btn btn-secondary btn-full"
            onClick={onLoadMore}
            disabled={loadingMore || !isOnline}
            title={!isOnline ? "Unavailable while offline" : undefined}
          >
            {loadingMore ? "Loading more..." : "Load more"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
