import Avatar from "./Avatar.jsx";

function StoryBarSkeleton() {
  return (
    <section
      className="card story-bar-card"
      aria-label="Loading stories"
      aria-busy="true"
    >
      <div className="story-bar-scroll">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="story-bubble-skeleton">
            <div className="skeleton story-ring-skeleton" />
            <div className="skeleton story-label-skeleton" />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function StoryBar({
  user,
  isOnline = true,
  groups = [],
  loading = false,
  error = null,
  myActiveCount = 0,
  unreadRepliesCount = 0,
  dailyLimit = 5,
  onRetry,
  onCreateStory,
  onOpenGroup,
}) {
  // Guests must see no stories UI at all.
  if (!user) {
    return null;
  }

  if (!isOnline) {
    return (
      <section className="card story-offline-strip" role="status" aria-label="Stories">
        <div className="story-offline-copy">
          <span className="story-offline-dot" aria-hidden="true" />
          <span>Stories need internet</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled
          title="Connect to the internet to create a story"
        >
          + Add
        </button>
      </section>
    );
  }

  if (loading) {
    return <StoryBarSkeleton />;
  }

  if (error) {
    return (
      <section className="card story-offline-strip" role="alert" aria-label="Stories">
        <span className="muted">
          {error.message || "We're having trouble loading stories right now."}
        </span>
        {onRetry ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : null}
      </section>
    );
  }

  const ownGroupIndex = groups.findIndex(
    (g) => g.isOwn || (user?.id && String(g.user?.id) === String(user.id))
  );
  const ownGroup = ownGroupIndex >= 0 ? groups[ownGroupIndex] : null;
  const otherGroups = groups.filter((_, idx) => idx !== ownGroupIndex);
  const limitReached = myActiveCount >= dailyLimit;

  function handleOwnPrimaryClick() {
    if (ownGroup && ownGroup.stories.length > 0) {
      onOpenGroup(ownGroupIndex, 0);
      return;
    }
    if (!isOnline || limitReached) return;
    onCreateStory();
  }

  function handleAddBadgeClick(event) {
    event.stopPropagation();
    if (!isOnline || limitReached) return;
    onCreateStory();
  }

  return (
    <section className="card story-bar-card" aria-label="Campus Stories">
      <div className="story-bar-scroll">
        {/* Always show "Your story" bubble first */}
        <div className="story-bubble-item">
          <div className="story-bubble-wrap">
            <button
              type="button"
              className={`story-avatar-btn ${
                ownGroup?.stories?.length ? "ring-own" : "ring-empty"
              }`}
              onClick={handleOwnPrimaryClick}
              disabled={!(ownGroup?.stories?.length) && (!isOnline || limitReached)}
              title={
                !isOnline
                  ? "Connect to the internet to create a story"
                  : !(ownGroup?.stories?.length) && limitReached
                    ? `Daily limit reached (${dailyLimit}/${dailyLimit})`
                    : ownGroup?.stories?.length
                      ? "View your story"
                      : "Create your story"
              }
              aria-label={
                ownGroup?.stories?.length ? "View your story" : "Create your story"
              }
            >
              <span className="story-avatar-inner">
                <Avatar name={user.name} src={user.avatar} size="fill" />
              </span>
            </button>

            {ownGroup && unreadRepliesCount > 0 ? (
              <span
                className="story-unread-badge"
                aria-label={`${unreadRepliesCount} unread ${
                  unreadRepliesCount === 1 ? "reply" : "replies"
                }`}
              >
                {unreadRepliesCount > 9 ? "9+" : unreadRepliesCount}
              </span>
            ) : null}

            <button
              type="button"
              className="story-add-badge"
              onClick={handleAddBadgeClick}
              disabled={!isOnline || limitReached}
              title={
                !isOnline
                  ? "Stories need internet"
                  : limitReached
                    ? `You reached ${dailyLimit} active stories today`
                    : "Add to your story"
              }
              aria-label="Add to your story"
            >
              +
            </button>
          </div>
          <span className="story-bubble-name">Your story</span>
        </div>

        {/* Other students' stories (unseen first) */}
        {otherGroups.map((group) => {
          const groupIndex = groups.findIndex(
            (g) => String(g.user?.id) === String(group.user?.id)
          );
          const firstUnseenIdx = group.stories.findIndex((s) => !s.seen);
          const startIdx = firstUnseenIdx >= 0 ? firstUnseenIdx : 0;
          const firstName = (group.user?.name || "Student").split(" ")[0];

          return (
            <div key={group.user?.id} className="story-bubble-item">
              <button
                type="button"
                className={`story-avatar-btn ${
                  group.hasUnseen ? "ring-unseen" : "ring-seen"
                }`}
                onClick={() => onOpenGroup(groupIndex, startIdx)}
                aria-label={`${group.user?.name}'s story${
                  group.hasUnseen ? " (unseen)" : " (seen)"
                }`}
              >
                <span className="story-avatar-inner">
                  <Avatar
                    name={group.user?.name}
                    src={group.user?.avatar}
                    size="fill"
                  />
                </span>
              </button>
              <span
                className={`story-bubble-name ${
                  group.hasUnseen ? "unseen" : ""
                }`}
              >
                {firstName}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
