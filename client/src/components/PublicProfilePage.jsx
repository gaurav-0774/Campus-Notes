import Avatar from "./Avatar.jsx";
import FeedList, { FeedSkeleton } from "./FeedList.jsx";

function formatMemberSince(isoDate) {
  if (!isoDate) return "";
  return new Date(isoDate).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });
}

export default function PublicProfilePage({
  profileUser,
  posts,
  loading,
  error,
  currentUser,
  isOnline = true,
  offlineIds,
  offlineProgressMap,
  onBack,
  onRetry,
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
}) {
  if (loading) {
    return (
      <div className="profile-stack">
        <div className="card profile-skeleton" aria-busy="true">
          <div className="skeleton skeleton-avatar-lg" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line short" />
        </div>
        <FeedSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="status-banner error" role="alert">
        <h2 className="status-title">Could not load profile</h2>
        <p className="status-text">{error}</p>
        <div className="profile-action-row" style={{ marginTop: "12px" }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
            Retry
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
            Back to Feed
          </button>
        </div>
      </div>
    );
  }

  if (!profileUser) {
    return null;
  }

  return (
    <div className="profile-stack">
      <div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          ← Back to Feed
        </button>
      </div>

      <section className="card profile-header-card" aria-label="Student public profile">
        <div className="profile-top">
          <Avatar name={profileUser.name} src={profileUser.avatar} size="lg" />
          <div className="profile-identity">
            <h1 className="profile-name">{profileUser.name}</h1>
            <p className="profile-meta">
              {profileUser.course} · {profileUser.year}
            </p>
            {profileUser.createdAt ? (
              <p className="profile-since">
                Member since {formatMemberSince(profileUser.createdAt)}
              </p>
            ) : null}
          </div>
        </div>

        {profileUser.bio ? <p className="profile-bio">{profileUser.bio}</p> : null}

        <div className="stats-grid single">
          <div className="stat-box">
            <span className="stat-value">{posts.length}</span>
            <span className="stat-label">Active Posts</span>
          </div>
        </div>
      </section>

      <FeedList
        posts={posts}
        loading={false}
        error=""
        user={currentUser}
        isOnline={isOnline}
        offlineIds={offlineIds}
        offlineProgressMap={offlineProgressMap}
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
        emptyTitle="No posts yet"
        emptyDescription={`${profileUser.name} has no active posts right now.`}
        showEmptyCta={false}
      />
    </div>
  );
}
