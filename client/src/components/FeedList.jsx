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
  onRetry,
  onGoUpload,
  onGoAuth,
  onOpenUser,
  onEditPost,
  onArchivePost,
  onDeletePost,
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
          onOpenUser={onOpenUser}
          onEditPost={onEditPost}
          onArchivePost={onArchivePost}
          onDeletePost={onDeletePost}
        />
      ))}
    </div>
  );
}
