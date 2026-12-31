import { useCallback, useEffect, useState } from "react";
import {
  actOnAdminReport,
  deleteAdminComment,
  deleteAdminPost,
  deleteAdminStory,
  deleteAdminUser,
  fetchAdminPosts,
  fetchAdminReports,
  fetchAdminStats,
  fetchAdminStories,
  fetchAdminUsers,
  resolveFileUrl,
  toggleBanAdminUser,
  toggleHideAdminPost,
  toggleHideAdminStory,
  toggleRoleAdminUser,
} from "../api/api.js";
import {
  FRIENDLY_FORBIDDEN_MESSAGE,
  getFriendlyError,
  getFriendlyErrorMeta,
  logDevError,
} from "../utils/errors.js";
import {
  formatStoryTag,
  formatStoryTimeRemaining,
  formatStoryTimeShort,
  getStoryGradientCss,
} from "../utils/storyUtils.js";
import ConfirmModal from "./ConfirmModal.jsx";
import StatusCard from "./StatusCard.jsx";

function formatStorageBytes(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return "0 MB";
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) {
    return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getBarToneClass(percent) {
  if (percent >= 90) return "danger";
  if (percent >= 75) return "warn";
  return "";
}

export default function AdminPage({
  currentUser,
  onBack,
  onToast,
  onApiUnreachable,
  onOpenPost,
}) {
  const [activeTab, setActiveTab] = useState("reports"); // "reports" | "posts" | "stories" | "users"
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState(null);

  const [reports, setReports] = useState([]);
  const [commentReports, setCommentReports] = useState([]);
  const [storyReplyReports, setStoryReplyReports] = useState([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState(null);

  const [postSearch, setPostSearch] = useState("");
  const [adminPosts, setAdminPosts] = useState([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsError, setPostsError] = useState(null);

  const [adminStories, setAdminStories] = useState([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
  const [storiesError, setStoriesError] = useState(null);

  const [userSearch, setUserSearch] = useState("");
  const [adminUsers, setAdminUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState(null);

  const [confirmAction, setConfirmAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const isAdmin = currentUser?.role === "admin";

  const loadDashboard = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const data = await fetchAdminStats();
      setStats(data);
    } catch (err) {
      logDevError("Admin stats", err);
      if (err?.name === "ApiUnreachableError") {
        onApiUnreachable(getFriendlyError(err));
      } else {
        setStatsError(getFriendlyErrorMeta(err));
      }
    } finally {
      setStatsLoading(false);
    }
  }, [onApiUnreachable]);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError(null);
    try {
      const data = await fetchAdminReports();
      setReports(data.reports || []);
      setCommentReports(data.commentReports || []);
      setStoryReplyReports(data.storyReplyReports || []);
    } catch (err) {
      logDevError("Admin reports", err);
      if (err?.name === "ApiUnreachableError") {
        onApiUnreachable(getFriendlyError(err));
      } else {
        setReportsError(getFriendlyErrorMeta(err));
      }
    } finally {
      setReportsLoading(false);
    }
  }, [onApiUnreachable]);

  const loadPosts = useCallback(
    async (query = "") => {
      setPostsLoading(true);
      setPostsError(null);
      try {
        const data = await fetchAdminPosts(query);
        setAdminPosts(data.posts || []);
      } catch (err) {
        logDevError("Admin posts", err);
        if (err?.name === "ApiUnreachableError") {
          onApiUnreachable(getFriendlyError(err));
        } else {
          setPostsError(getFriendlyErrorMeta(err));
        }
      } finally {
        setPostsLoading(false);
      }
    },
    [onApiUnreachable]
  );

  const loadStories = useCallback(async () => {
    setStoriesLoading(true);
    setStoriesError(null);
    try {
      const data = await fetchAdminStories();
      setAdminStories(data.stories || []);
    } catch (err) {
      logDevError("Admin stories", err);
      if (err?.name === "ApiUnreachableError") {
        onApiUnreachable(getFriendlyError(err));
      } else {
        setStoriesError(getFriendlyErrorMeta(err));
      }
    } finally {
      setStoriesLoading(false);
    }
  }, [onApiUnreachable]);

  const loadUsers = useCallback(
    async (query = "") => {
      setUsersLoading(true);
      setUsersError(null);
      try {
        const data = await fetchAdminUsers(query);
        setAdminUsers(data.users || []);
      } catch (err) {
        logDevError("Admin users", err);
        if (err?.name === "ApiUnreachableError") {
          onApiUnreachable(getFriendlyError(err));
        } else {
          setUsersError(getFriendlyErrorMeta(err));
        }
      } finally {
        setUsersLoading(false);
      }
    },
    [onApiUnreachable]
  );

  useEffect(() => {
    if (!isAdmin) return;
    loadDashboard();
    loadReports();
  }, [isAdmin, loadDashboard, loadReports]);

  useEffect(() => {
    if (!isAdmin || activeTab !== "posts") return undefined;
    const timer = setTimeout(() => {
      loadPosts(postSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [isAdmin, activeTab, postSearch, loadPosts]);

  useEffect(() => {
    if (!isAdmin || activeTab !== "stories") return;
    loadStories();
  }, [isAdmin, activeTab, loadStories]);

  useEffect(() => {
    if (!isAdmin || activeTab !== "users") return undefined;
    const timer = setTimeout(() => {
      loadUsers(userSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [isAdmin, activeTab, userSearch, loadUsers]);

  if (!isAdmin) {
    return (
      <StatusCard
        error={{
          title: "Access restricted",
          message: FRIENDLY_FORBIDDEN_MESSAGE,
          isNotFound: false,
        }}
        onGoFeed={onBack}
        asPage
      />
    );
  }

  async function runReportAction(reportId, action, successMsg) {
    setActionBusy(true);
    try {
      await actOnAdminReport(reportId, action);
      onToast(successMsg);
      await Promise.all([loadReports(), loadDashboard()]);
      if (activeTab === "posts") loadPosts(postSearch);
      if (activeTab === "users") loadUsers(userSearch);
    } catch (err) {
      logDevError("Admin report action", err);
      onToast(getFriendlyError(err), "error");
    } finally {
      setActionBusy(false);
      setConfirmAction(null);
    }
  }

  async function handleConfirmModal() {
    if (!confirmAction) return;
    setActionBusy(true);
    try {
      if (confirmAction.kind === "report") {
        await actOnAdminReport(confirmAction.reportId, confirmAction.action);
        onToast(confirmAction.successMsg);
        await Promise.all([loadReports(), loadDashboard()]);
      } else if (confirmAction.kind === "delete-post") {
        await deleteAdminPost(confirmAction.postId);
        onToast("Post deleted by admin.");
        await Promise.all([loadPosts(postSearch), loadReports(), loadDashboard()]);
      } else if (confirmAction.kind === "delete-story") {
        await deleteAdminStory(confirmAction.storyId);
        setAdminStories((prev) =>
          prev.filter((item) => item.id !== confirmAction.storyId)
        );
        onToast("Story deleted by admin.");
        await loadDashboard();
      } else if (confirmAction.kind === "ban-story-uploader") {
        await toggleBanAdminUser(confirmAction.userId);
        onToast(`${confirmAction.userName} has been suspended.`);
        await Promise.all([loadStories(), loadDashboard()]);
      } else if (confirmAction.kind === "delete-comment") {
        await deleteAdminComment(confirmAction.commentId);
        onToast("Comment deleted by admin.");
        await Promise.all([loadReports(), loadDashboard()]);
      } else if (confirmAction.kind === "ban-user") {
        const res = await toggleBanAdminUser(confirmAction.userId);
        onToast(
          res.user.isBanned
            ? `${res.user.name} has been suspended.`
            : `${res.user.name} has been unbanned.`
        );
        await loadUsers(userSearch);
      } else if (confirmAction.kind === "role-user") {
        const res = await toggleRoleAdminUser(confirmAction.userId);
        onToast(
          res.user.role === "admin"
            ? `${res.user.name} promoted to admin.`
            : `${res.user.name} set to student.`
        );
        await loadUsers(userSearch);
      } else if (confirmAction.kind === "delete-user") {
        await deleteAdminUser(confirmAction.userId);
        setAdminUsers((prev) =>
          prev.filter((item) => String(item.id) !== String(confirmAction.userId))
        );
        onToast(`${confirmAction.userName} deleted permanently.`);
        await Promise.all([
          loadDashboard(),
          loadReports(),
          ...(adminPosts.length > 0 ? [loadPosts(postSearch)] : []),
        ]);
      }
    } catch (err) {
      logDevError("Admin confirm action", err);
      onToast(getFriendlyError(err), "error");
    } finally {
      setActionBusy(false);
      setConfirmAction(null);
    }
  }

  async function handleToggleHideStory(story) {
    try {
      const data = await toggleHideAdminStory(story.id);
      setAdminStories((prev) =>
        prev.map((item) => (item.id === story.id ? data.story : item))
      );
      onToast(data.story.isHidden ? "Story hidden." : "Story unhidden.");
      await loadDashboard();
    } catch (err) {
      logDevError("Admin toggle story visibility", err);
      onToast(getFriendlyError(err), "error");
    }
  }

  async function handleToggleHidePost(post) {
    try {
      const data = await toggleHideAdminPost(post.id);
      setAdminPosts((prev) =>
        prev.map((item) => (item.id === post.id ? data.post : item))
      );
      onToast(data.post.isHidden ? "Post hidden from feed." : "Post unhidden.");
      await Promise.all([loadReports(), loadDashboard()]);
    } catch (err) {
      logDevError("Admin toggle visibility", err);
      onToast(getFriendlyError(err), "error");
    }
  }

  return (
    <div className="profile-stack">
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="auth-title">Admin Panel</h1>
          <p className="muted">Moderation, reports, posts, and user management.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
          ← Feed
        </button>
      </div>

      {/* Dashboard Stats */}
      <section className="card" aria-label="Admin dashboard metrics">
        {statsLoading ? (
          <div className="admin-stats-grid" aria-busy="true">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="stat-box">
                <div className="skeleton skeleton-line shorter" />
              </div>
            ))}
          </div>
        ) : statsError ? (
          <StatusCard compact error={statsError} onRetry={loadDashboard} />
        ) : stats ? (
          <div className="admin-stats-grid">
            <div className="stat-box">
              <span className="stat-value">{stats.totalUsers}</span>
              <span className="stat-label">Users</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">{stats.totalPosts}</span>
              <span className="stat-label">Posts</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">{stats.totalComments}</span>
              <span className="stat-label">Comments</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">{stats.pendingReports}</span>
              <span className="stat-label">Pending Reports</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">{stats.postsLast7Days}</span>
              <span className="stat-label">Last 7 Days</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">{stats.activeStories ?? 0}</span>
              <span className="stat-label">Active Stories</span>
            </div>
          </div>
        ) : null}
      </section>

      {/* Storage & Usage Card */}
      {!statsLoading && !statsError && stats ? (
        <section className="card storage-stats-card" aria-label="Storage and resource usage">
          <div className="section-head" style={{ marginBottom: "10px" }}>
            <h2 className="section-subtitle" style={{ marginBottom: 0 }}>
              Storage &amp; Usage
            </h2>
            <span className="muted results-meta">
              {stats.storage?.cloudinary?.plan
                ? `Cloudinary: ${stats.storage.cloudinary.plan}`
                : "Cluster Summary"}
            </span>
          </div>

          <div className="storage-summary-row">
            <div className="stat-box">
              <span className="stat-value">
                {stats.storage?.totalUsers ?? stats.totalUsers}
              </span>
              <span className="stat-label">Total Users</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">
                {stats.storage?.totalPosts ?? stats.totalPosts}
              </span>
              <span className="stat-label">Total Posts</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">
                {stats.storage?.totalFiles ?? stats.totalFiles ?? stats.totalPosts}
              </span>
              <span className="stat-label">Files</span>
            </div>
          </div>

          {stats.storage?.database || stats.storage?.cloudinary ? (
            <div className="storage-bars">
              {stats.storage?.database ? (
                <div className="storage-meter">
                  <div className="storage-meter-head">
                    <strong>MongoDB Database</strong>
                    <span className="muted">
                      {formatStorageBytes(stats.storage.database.usedBytes)} / 512 MB (
                      {stats.storage.database.usedPercent}%)
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${getBarToneClass(
                        stats.storage.database.usedPercent
                      )}`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(1, stats.storage.database.usedPercent)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ) : null}

              {stats.storage?.cloudinary ? (
                <div className="storage-meter">
                  <div className="storage-meter-head">
                    <strong>Cloudinary Usage</strong>
                    <span className="muted">
                      {stats.storage.cloudinary.mode === "bytes"
                        ? `${formatStorageBytes(stats.storage.cloudinary.used)} / ${formatStorageBytes(stats.storage.cloudinary.limit)} (${stats.storage.cloudinary.usedPercent}%)`
                        : `${Number(stats.storage.cloudinary.used).toFixed(2)} / ${stats.storage.cloudinary.limit} credits (${stats.storage.cloudinary.usedPercent}%)`}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${getBarToneClass(
                        stats.storage.cloudinary.usedPercent
                      )}`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(1, stats.storage.cloudinary.usedPercent)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Admin Tabs */}
      <div className="segmented admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "reports"}
          className={`segmented-btn ${activeTab === "reports" ? "active" : ""}`}
          onClick={() => setActiveTab("reports")}
        >
          Reports ({reports.length + commentReports.length + storyReplyReports.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "posts"}
          className={`segmented-btn ${activeTab === "posts" ? "active" : ""}`}
          onClick={() => setActiveTab("posts")}
        >
          Posts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "stories"}
          className={`segmented-btn ${activeTab === "stories" ? "active" : ""}`}
          onClick={() => setActiveTab("stories")}
        >
          Stories
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "users"}
          className={`segmented-btn ${activeTab === "users" ? "active" : ""}`}
          onClick={() => setActiveTab("users")}
        >
          Users
        </button>
      </div>

      {/* Reports Tab */}
      {activeTab === "reports" ? (
        reportsLoading ? (
          <div className="card loading-panel">
            <div className="spinner" aria-hidden="true" />
            <p className="muted">Loading pending reports...</p>
          </div>
        ) : reportsError ? (
          <StatusCard error={reportsError} onRetry={loadReports} />
        ) : reports.length === 0 &&
            commentReports.length === 0 &&
            storyReplyReports.length === 0 ? (
          <section className="card empty-state">
            <h2 className="empty-title">No pending reports</h2>
            <p className="muted">All reported posts, comments, and replies have been reviewed.</p>
          </section>
        ) : (
          <div className="feed-list">
            {reports.map((group) => {
              const p = group.post;
              const isSelf = String(p.uploader?.id) === String(currentUser.id);
              return (
                <article key={p.id} className="card admin-report-card">
                  <div className="admin-card-head">
                    <div>
                      <h2 className="offline-item-title">{p.title}</h2>
                      <p className="muted">
                        By {p.uploader?.name} · {p.subject} · {p.fileName}
                      </p>
                    </div>
                    <div className="admin-badges">
                      <span className="outbox-badge failed">
                        {group.reportCount}{" "}
                        {group.reportCount === 1 ? "report" : "reports"}
                      </span>
                      {p.isHidden ? (
                        <span className="outbox-badge pending">Hidden</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="tags-row" style={{ marginTop: "10px" }}>
                    {Object.entries(group.reasonCounts || {}).map(
                      ([reason, count]) => (
                        <span key={reason} className="tag-pill">
                          {reason}: {count}
                        </span>
                      )
                    )}
                  </div>

                  {group.reports.some((r) => r.note) ? (
                    <div className="report-notes-box">
                      {group.reports
                        .filter((r) => r.note)
                        .slice(0, 3)
                        .map((r) => (
                          <p key={r.id} className="muted" style={{ margin: "2px 0" }}>
                            <strong>{r.reporter?.name}:</strong> {r.note}
                          </p>
                        ))}
                    </div>
                  ) : null}

                  <div className="profile-action-row" style={{ marginTop: "12px" }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenPost?.(p.id)}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={actionBusy}
                      onClick={() =>
                        runReportAction(
                          group.id,
                          "dismiss",
                          "Reports dismissed and post restored."
                        )
                      }
                    >
                      Dismiss reports
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={actionBusy}
                      onClick={() =>
                        runReportAction(group.id, "hide", "Post hidden from feed.")
                      }
                    >
                      Hide post
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      disabled={actionBusy}
                      onClick={() =>
                        setConfirmAction({
                          kind: "report",
                          reportId: group.id,
                          action: "delete",
                          title: "Delete reported post?",
                          message:
                            "This cannot be undone. The post and its stored file will be permanently deleted.",
                          confirmLabel: "Delete post",
                          successMsg: "Post and file deleted.",
                        })
                      }
                    >
                      Delete post
                    </button>
                    {!isSelf ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={actionBusy || p.uploader?.isBanned}
                        onClick={() =>
                          setConfirmAction({
                            kind: "report",
                            reportId: group.id,
                            action: "ban_uploader",
                            title: `Suspend ${p.uploader?.name}?`,
                            message:
                              "This user will be banned from logging in, uploading, liking, or commenting.",
                            confirmLabel: "Ban uploader",
                            successMsg: "Uploader suspended and post hidden.",
                          })
                        }
                      >
                        {p.uploader?.isBanned ? "Uploader Banned" : "Ban uploader"}
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}

            {commentReports.map((rep) => (
              <article key={rep.id} className="card admin-report-card">
                <div className="admin-card-head">
                  <div>
                    <h2 className="offline-item-title">Reported Comment</h2>
                    <p className="muted">
                      By {rep.comment?.author?.name} · Reason: {rep.reason}
                    </p>
                  </div>
                  <span className="outbox-badge failed">Comment</span>
                </div>
                <p className="comment-text" style={{ marginTop: "8px" }}>
                  &ldquo;{rep.comment?.text}&rdquo;
                </p>
                {rep.note ? (
                  <p className="muted" style={{ marginTop: "6px" }}>
                    Note from {rep.reporter?.name}: {rep.note}
                  </p>
                ) : null}
                <div className="profile-action-row" style={{ marginTop: "12px" }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actionBusy}
                    onClick={() =>
                      runReportAction(rep.id, "dismiss", "Comment report dismissed.")
                    }
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost-danger btn-sm"
                    disabled={actionBusy}
                    onClick={() =>
                      setConfirmAction({
                        kind: "delete-comment",
                        commentId: rep.comment?.id,
                        title: "Delete reported comment?",
                        message: "This will permanently remove the comment.",
                        confirmLabel: "Delete comment",
                      })
                    }
                  >
                    Delete comment
                  </button>
                </div>
              </article>
            ))}

            {storyReplyReports.map((rep) => {
              const isSelf =
                String(rep.reply?.from?.id) === String(currentUser.id);
              return (
                <article key={rep.id} className="card admin-report-card">
                  <div className="admin-card-head">
                    <div>
                      <h2 className="offline-item-title">Reported Story Reply</h2>
                      <p className="muted">
                        By {rep.reply?.from?.name} · Reason: {rep.reason}
                      </p>
                    </div>
                    <div className="admin-badges">
                      <span className="outbox-badge failed">Story Reply</span>
                      {rep.reply?.from?.isBanned ? (
                        <span className="outbox-badge pending">Banned</span>
                      ) : null}
                    </div>
                  </div>
                  <p className="comment-text" style={{ marginTop: "8px" }}>
                    &ldquo;{rep.reply?.text}&rdquo;
                  </p>
                  {rep.note ? (
                    <p className="muted" style={{ marginTop: "6px" }}>
                      Note from {rep.reporter?.name}: {rep.note}
                    </p>
                  ) : null}
                  <div className="profile-action-row" style={{ marginTop: "12px" }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={actionBusy}
                      onClick={() =>
                        runReportAction(
                          rep.id,
                          "dismiss",
                          "Reply report dismissed."
                        )
                      }
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      disabled={actionBusy}
                      onClick={() =>
                        setConfirmAction({
                          kind: "report",
                          reportId: rep.id,
                          action: "delete",
                          title: "Delete reported story reply?",
                          message: "This will permanently remove the private reply.",
                          confirmLabel: "Delete reply",
                          successMsg: "Story reply deleted.",
                        })
                      }
                    >
                      Delete reply
                    </button>
                    {!isSelf ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={actionBusy || Boolean(rep.reply?.from?.isBanned)}
                        onClick={() =>
                          setConfirmAction({
                            kind: "report",
                            reportId: rep.id,
                            action: "ban_uploader",
                            title: `Suspend ${rep.reply?.from?.name}?`,
                            message:
                              "This user will be banned from logging in, posting, liking, replying, and commenting.",
                            confirmLabel: "Ban sender",
                            successMsg: "Sender suspended and report resolved.",
                          })
                        }
                      >
                        {rep.reply?.from?.isBanned ? "Sender Banned" : "Ban sender"}
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : null}

      {/* Posts Tab */}
      {activeTab === "posts" ? (
        <div className="profile-stack">
          <div className="card discovery-card">
            <input
              type="text"
              className="search-input"
              style={{ paddingLeft: "14px" }}
              placeholder="Search all posts by title, subject, course, or tags..."
              value={postSearch}
              onChange={(e) => setPostSearch(e.target.value)}
            />
          </div>

          {postsLoading ? (
            <div className="card loading-panel">
              <div className="spinner" aria-hidden="true" />
              <p className="muted">Loading posts...</p>
            </div>
          ) : postsError ? (
            <StatusCard
              error={postsError}
              onRetry={() => loadPosts(postSearch)}
            />
          ) : adminPosts.length === 0 ? (
            <section className="card empty-state">
              <h2 className="empty-title">No posts found</h2>
            </section>
          ) : (
            <div className="feed-list">
              {adminPosts.map((post) => (
                <article key={post.id} className="card admin-report-card">
                  <div className="admin-card-head">
                    <div>
                      <h2 className="offline-item-title">{post.title}</h2>
                      <p className="muted">
                        {post.uploader?.name} · {post.subject} · {post.course} ({post.year})
                      </p>
                    </div>
                    <div className="admin-badges">
                      {post.isHidden ? (
                        <span className="outbox-badge failed">Hidden</span>
                      ) : null}
                      {post.isArchived ? (
                        <span className="outbox-badge pending">Archived</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="profile-action-row" style={{ marginTop: "12px" }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleToggleHidePost(post)}
                    >
                      {post.isHidden ? "Unhide" : "Hide"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      onClick={() =>
                        setConfirmAction({
                          kind: "delete-post",
                          postId: post.id,
                          title: "Delete post permanently?",
                          message:
                            "This cannot be undone. The post and its uploaded file will be permanently removed.",
                          confirmLabel: "Delete",
                        })
                      }
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* Stories Tab */}
      {activeTab === "stories" ? (
        storiesLoading ? (
          <div className="card loading-panel">
            <div className="spinner" aria-hidden="true" />
            <p className="muted">Loading active stories...</p>
          </div>
        ) : storiesError ? (
          <StatusCard error={storiesError} onRetry={loadStories} />
        ) : adminStories.length === 0 ? (
          <section className="card empty-state">
            <h2 className="empty-title">No active stories</h2>
            <p className="muted">Stories posted by students appear here for 24 hours.</p>
          </section>
        ) : (
          <div className="feed-list">
            {adminStories.map((story) => {
              const isSelf = String(story.user?.id) === String(currentUser.id);
              const tagText = formatStoryTag(story.tag);
              return (
                <article key={story.id} className="card admin-report-card">
                  <div className="admin-story-row">
                    {story.type === "image" && story.mediaUrl ? (
                      <img
                        src={resolveFileUrl(story.mediaUrl)}
                        alt={story.caption || "Story preview"}
                        className="admin-story-thumb"
                        loading="lazy"
                      />
                    ) : (
                      <div
                        className="admin-story-thumb admin-story-text-thumb"
                        style={{ background: getStoryGradientCss(story.bg) }}
                      >
                        <span>{(story.text || "").slice(0, 42)}</span>
                      </div>
                    )}

                    <div className="admin-story-meta">
                      <div className="admin-card-head">
                        <div>
                          <h2 className="offline-item-title">
                            {story.user?.name || "Unknown Student"}
                          </h2>
                          <p className="muted" style={{ margin: "2px 0 0", fontSize: "0.8rem" }}>
                            {story.type === "image" ? "Image" : "Text"} ·{" "}
                            {formatStoryTimeShort(story.createdAt)} ·{" "}
                            {formatStoryTimeRemaining(story.expiresAt)} ·{" "}
                            {story.viewersCount ?? 0} views
                          </p>
                        </div>
                        <div className="admin-badges">
                          {story.pendingReports > 0 ? (
                            <span className="outbox-badge failed">
                              {story.pendingReports}{" "}
                              {story.pendingReports === 1 ? "report" : "reports"}
                            </span>
                          ) : null}
                          {story.isHidden ? (
                            <span className="outbox-badge pending">Hidden</span>
                          ) : null}
                          {story.user?.isBanned ? (
                            <span className="outbox-badge failed">Banned</span>
                          ) : null}
                        </div>
                      </div>

                      {tagText ? (
                        <div className="tags-row" style={{ margin: "6px 0 0" }}>
                          <span className="tag-pill">{tagText}</span>
                        </div>
                      ) : null}

                      {story.caption ? (
                        <p className="muted" style={{ margin: "6px 0 0", fontSize: "0.84rem" }}>
                          {story.caption}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {story.reports?.length > 0 ? (
                    <div className="report-notes-box">
                      {Object.entries(story.reasonCounts || {}).map(
                        ([reason, count]) => (
                          <span
                            key={reason}
                            className="tag-pill"
                            style={{ marginRight: "6px" }}
                          >
                            {reason}: {count}
                          </span>
                        )
                      )}
                      {story.reports
                        .filter((r) => r.note)
                        .slice(0, 3)
                        .map((r) => (
                          <p key={r.id} className="muted" style={{ margin: "4px 0 0" }}>
                            <strong>{r.reporter?.name}:</strong> {r.note}
                          </p>
                        ))}
                    </div>
                  ) : null}

                  <div className="profile-action-row" style={{ marginTop: "12px" }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleToggleHideStory(story)}
                    >
                      {story.isHidden ? "Unhide" : "Hide"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      onClick={() =>
                        setConfirmAction({
                          kind: "delete-story",
                          storyId: story.id,
                          title: "Delete story permanently?",
                          message:
                            "This cannot be undone. The story and its stored image will be permanently deleted.",
                          confirmLabel: "Delete story",
                        })
                      }
                    >
                      Delete
                    </button>
                    {!isSelf ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={Boolean(story.user?.isBanned)}
                        onClick={() =>
                          setConfirmAction({
                            kind: "ban-story-uploader",
                            userId: story.user?.id,
                            userName: story.user?.name || "this student",
                            title: `Suspend ${story.user?.name}?`,
                            message:
                              "This user will be banned and all their stories will disappear from the feed.",
                            confirmLabel: "Ban uploader",
                          })
                        }
                      >
                        {story.user?.isBanned ? "Uploader Banned" : "Ban uploader"}
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : null}

      {/* Users Tab */}
      {activeTab === "users" ? (
        <div className="profile-stack">
          <div className="card discovery-card">
            <input
              type="text"
              className="search-input"
              style={{ paddingLeft: "14px" }}
              placeholder="Search users by name, email, or course..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
          </div>

          {usersLoading ? (
            <div className="card loading-panel">
              <div className="spinner" aria-hidden="true" />
              <p className="muted">Loading users...</p>
            </div>
          ) : usersError ? (
            <StatusCard
              error={usersError}
              onRetry={() => loadUsers(userSearch)}
            />
          ) : adminUsers.length === 0 ? (
            <section className="card empty-state">
              <h2 className="empty-title">No users found</h2>
            </section>
          ) : (
            <div className="feed-list">
              {adminUsers.map((u) => {
                const isSelf = String(u.id) === String(currentUser.id);
                return (
                  <article key={u.id} className="card admin-report-card">
                    <div className="admin-card-head">
                      <div>
                        <h2 className="offline-item-title">
                          {u.name} {isSelf ? "(You)" : ""}
                        </h2>
                        {u.email ? (
                          <p className="muted" style={{ margin: "2px 0 0", fontSize: "0.82rem" }}>
                            {u.email}
                          </p>
                        ) : null}
                        <p className="muted">
                          {u.course} · {u.year} · {u.postCount}{" "}
                          {u.postCount === 1 ? "post" : "posts"} · {u.commentCount ?? 0}{" "}
                          {(u.commentCount ?? 0) === 1 ? "comment" : "comments"}
                        </p>
                      </div>
                      <div className="admin-badges">
                        <span
                          className={`type-badge ${
                            u.role === "admin" ? "badge-paper" : "badge-notes"
                          }`}
                        >
                          {u.role}
                        </span>
                        {u.isBanned ? (
                          <span className="outbox-badge failed">Banned</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="profile-action-row admin-user-actions" style={{ marginTop: "12px" }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          u.isBanned ? "btn-secondary" : "btn-ghost-danger"
                        }`}
                        disabled={isSelf}
                        title={isSelf ? "You cannot ban yourself" : undefined}
                        onClick={() =>
                          setConfirmAction({
                            kind: "ban-user",
                            userId: u.id,
                            title: u.isBanned
                              ? `Unban ${u.name}?`
                              : `Suspend ${u.name}?`,
                            message: u.isBanned
                              ? "This student will be able to log in and participate again."
                              : "This student will be blocked from logging in, uploading, commenting, and liking.",
                            confirmLabel: u.isBanned ? "Unban" : "Ban User",
                          })
                        }
                      >
                        {u.isBanned ? "Unban" : "Ban"}
                      </button>

                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isSelf}
                        title={isSelf ? "You cannot demote yourself" : undefined}
                        onClick={() =>
                          setConfirmAction({
                            kind: "role-user",
                            userId: u.id,
                            title:
                              u.role === "admin"
                                ? `Demote ${u.name} to student?`
                                : `Promote ${u.name} to admin?`,
                            message:
                              u.role === "admin"
                                ? "They will lose access to the Admin Panel."
                                : "They will gain full moderation and user management access.",
                            confirmLabel:
                              u.role === "admin" ? "Demote" : "Promote",
                          })
                        }
                      >
                        {u.role === "admin" ? "Demote" : "Promote Admin"}
                      </button>

                      {!isSelf && u.role !== "admin" ? (
                        <div className="admin-delete-block">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() =>
                              setConfirmAction({
                                kind: "delete-user",
                                userId: u.id,
                                userName: u.name,
                                requiredText: u.email,
                                requiredLabel: `Type ${u.email} to confirm`,
                                title: `Delete ${u.name}?`,
                                message:
                                  "This cannot be undone. All of this user's posts, stored files, comments, likes, and reports will be permanently removed.",
                                details: (
                                  <>
                                    <div>
                                      <strong>Name:</strong> {u.name}
                                    </div>
                                    <div>
                                      <strong>Email:</strong> {u.email}
                                    </div>
                                    <div>
                                      <strong>Will delete:</strong> {u.postCount}{" "}
                                      {u.postCount === 1 ? "post" : "posts"},{" "}
                                      {u.commentCount ?? 0}{" "}
                                      {(u.commentCount ?? 0) === 1
                                        ? "comment"
                                        : "comments"}
                                    </div>
                                  </>
                                ),
                                confirmLabel: "Delete",
                              })
                            }
                          >
                            Delete
                          </button>
                          <span className="admin-delete-hint">
                            Ban if you only want to suspend.
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || "Confirm Action"}
        message={confirmAction?.message || ""}
        details={confirmAction?.details || null}
        requiredText={confirmAction?.requiredText || ""}
        requiredLabel={confirmAction?.requiredLabel || ""}
        confirmLabel={confirmAction?.confirmLabel || "Confirm"}
        danger
        loading={actionBusy}
        onConfirm={handleConfirmModal}
        onCancel={() => {
          if (!actionBusy) setConfirmAction(null);
        }}
      />
    </div>
  );
}
