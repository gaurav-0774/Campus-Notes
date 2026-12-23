import { useCallback, useEffect, useState } from "react";
import {
  actOnAdminReport,
  deleteAdminComment,
  deleteAdminPost,
  fetchAdminPosts,
  fetchAdminReports,
  fetchAdminStats,
  fetchAdminUsers,
  toggleBanAdminUser,
  toggleHideAdminPost,
  toggleRoleAdminUser,
} from "../api/api.js";
import ConfirmModal from "./ConfirmModal.jsx";

export default function AdminPage({
  currentUser,
  onBack,
  onToast,
  onApiUnreachable,
  onOpenPost,
}) {
  const [activeTab, setActiveTab] = useState("reports"); // "reports" | "posts" | "users"
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");

  const [reports, setReports] = useState([]);
  const [commentReports, setCommentReports] = useState([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState("");

  const [postSearch, setPostSearch] = useState("");
  const [adminPosts, setAdminPosts] = useState([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsError, setPostsError] = useState("");

  const [userSearch, setUserSearch] = useState("");
  const [adminUsers, setAdminUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState("");

  const [confirmAction, setConfirmAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const isAdmin = currentUser?.role === "admin";

  const loadDashboard = useCallback(async () => {
    setStatsLoading(true);
    setStatsError("");
    try {
      const data = await fetchAdminStats();
      setStats(data);
    } catch (err) {
      if (err?.name === "ApiUnreachableError") {
        onApiUnreachable(err.message);
      } else {
        setStatsError(err?.message || "Failed to load admin dashboard.");
      }
    } finally {
      setStatsLoading(false);
    }
  }, [onApiUnreachable]);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError("");
    try {
      const data = await fetchAdminReports();
      setReports(data.reports || []);
      setCommentReports(data.commentReports || []);
    } catch (err) {
      if (err?.name === "ApiUnreachableError") {
        onApiUnreachable(err.message);
      } else {
        setReportsError(err?.message || "Failed to load pending reports.");
      }
    } finally {
      setReportsLoading(false);
    }
  }, [onApiUnreachable]);

  const loadPosts = useCallback(
    async (query = "") => {
      setPostsLoading(true);
      setPostsError("");
      try {
        const data = await fetchAdminPosts(query);
        setAdminPosts(data.posts || []);
      } catch (err) {
        if (err?.name === "ApiUnreachableError") {
          onApiUnreachable(err.message);
        } else {
          setPostsError(err?.message || "Failed to load posts.");
        }
      } finally {
        setPostsLoading(false);
      }
    },
    [onApiUnreachable]
  );

  const loadUsers = useCallback(
    async (query = "") => {
      setUsersLoading(true);
      setUsersError("");
      try {
        const data = await fetchAdminUsers(query);
        setAdminUsers(data.users || []);
      } catch (err) {
        if (err?.name === "ApiUnreachableError") {
          onApiUnreachable(err.message);
        } else {
          setUsersError(err?.message || "Failed to load users.");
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
    if (!isAdmin || activeTab !== "users") return undefined;
    const timer = setTimeout(() => {
      loadUsers(userSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [isAdmin, activeTab, userSearch, loadUsers]);

  if (!isAdmin) {
    return (
      <div className="status-banner error" role="alert">
        <h1 className="status-title">Access Denied</h1>
        <p className="status-text">
          You need administrator permissions to view the Admin Panel.
        </p>
        <div style={{ marginTop: "12px" }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onBack}>
            Back to Feed
          </button>
        </div>
      </div>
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
      onToast(err?.message || "Moderation action failed.", "error");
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
      }
    } catch (err) {
      onToast(err?.message || "Admin action failed.", "error");
    } finally {
      setActionBusy(false);
      setConfirmAction(null);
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
      onToast(err?.message || "Failed to update visibility.", "error");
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
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="stat-box">
                <div className="skeleton skeleton-line shorter" />
              </div>
            ))}
          </div>
        ) : statsError ? (
          <div className="status-banner error compact" style={{ marginBottom: 0 }}>
            <p className="status-text">{statsError}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ marginTop: "8px" }}
              onClick={loadDashboard}
            >
              Retry
            </button>
          </div>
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
          </div>
        ) : null}
      </section>

      {/* Admin Tabs */}
      <div className="segmented admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "reports"}
          className={`segmented-btn ${activeTab === "reports" ? "active" : ""}`}
          onClick={() => setActiveTab("reports")}
        >
          Reports ({reports.length + commentReports.length})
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
          <div className="status-banner error">
            <p className="status-text">{reportsError}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ marginTop: "10px" }}
              onClick={loadReports}
            >
              Retry
            </button>
          </div>
        ) : reports.length === 0 && commentReports.length === 0 ? (
          <section className="card empty-state">
            <h2 className="empty-title">No pending reports</h2>
            <p className="muted">All reported posts and comments have been reviewed.</p>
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
            <div className="status-banner error">
              <p className="status-text">{postsError}</p>
            </div>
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
            <div className="status-banner error">
              <p className="status-text">{usersError}</p>
            </div>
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
                        <p className="muted">
                          {u.course} · {u.year} · {u.postCount}{" "}
                          {u.postCount === 1 ? "post" : "posts"}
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

                    <div className="profile-action-row" style={{ marginTop: "12px" }}>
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
