import { useEffect, useMemo, useState } from "react";
import { getFriendlyError, logDevError } from "../utils/errors.js";
import { normalizePickedFile } from "../utils/files.js";
import {
  COURSE_SUGGESTIONS,
  mergeOptionValues,
  YEAR_OPTIONS,
} from "../utils/formOptions.js";
import Avatar from "./Avatar.jsx";
import Combobox from "./Combobox.jsx";
import ConfirmModal from "./ConfirmModal.jsx";
import FeedList from "./FeedList.jsx";
import Select from "./Select.jsx";
import StatusCard from "./StatusCard.jsx";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

function formatMemberSince(isoDate) {
  if (!isoDate) return "";
  return new Date(isoDate).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });
}

function formatBytes(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ProfilePage({
  user,
  stats,
  isOnline = true,
  filterOptions,
  offlineIds,
  offlineProgressMap,
  outboxItems = [],
  syncingOutbox = false,
  onRetryOutboxItem,
  onRemoveOutboxItem,
  profileLoading,
  profileError,
  onRetryProfile,
  activeTab,
  onTabChange,
  activePosts,
  archivedPosts,
  postsLoading,
  postsError,
  onRetryPosts,
  onUpdateProfile,
  onChangePassword,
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
  onGoUpload,
  onOpenAdmin,
  showInstallOption = false,
  onInstallApp,
  onLogout,
  onApiUnreachable,
}) {
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  const courseSuggestions = useMemo(
    () => mergeOptionValues(COURSE_SUGGESTIONS, filterOptions?.courses),
    [filterOptions?.courses]
  );

  const [name, setName] = useState(user?.name || "");
  const [course, setCourse] = useState(user?.course || "");
  const [year, setYear] = useState(user?.year || "1st Year");
  const [bio, setBio] = useState(user?.bio || "");
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFormError, setProfileFormError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    if (!showEditProfile) {
      setName(user?.name || "");
      setCourse(user?.course || "");
      setYear(user?.year || "1st Year");
      setBio(user?.bio || "");
    }
  }, [user, showEditProfile]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  function openEditForm() {
    if (!isOnline) return;
    setName(user?.name || "");
    setCourse(user?.course || "");
    setYear(user?.year || "1st Year");
    setBio(user?.bio || "");
    setAvatarFile(null);
    setRemoveAvatar(false);
    setProfileFormError("");
    setShowChangePassword(false);
    setShowEditProfile((prev) => !prev);
  }

  function openPasswordForm() {
    if (!isOnline) return;
    setCurrentPassword("");
    setNewPassword("");
    setPasswordError("");
    setShowEditProfile(false);
    setShowChangePassword((prev) => !prev);
  }

  function handleAvatarPick(event) {
    setProfileFormError("");
    const picked = event.target.files?.[0];
    if (!picked) {
      setAvatarFile(null);
      return;
    }
    const normalized = normalizePickedFile(picked, { allowPdf: false });
    if (!normalized) {
      setAvatarFile(null);
      setProfileFormError("Avatar must be a JPG, PNG, or WEBP image.");
      event.target.value = "";
      return;
    }
    if (normalized.size > MAX_AVATAR_BYTES) {
      setAvatarFile(null);
      setProfileFormError("Avatar image exceeds the 2MB limit.");
      event.target.value = "";
      return;
    }
    setAvatarFile(normalized);
    setRemoveAvatar(false);
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    setProfileFormError("");

    const trimmedName = name.trim();
    const trimmedCourse = course.trim();
    const trimmedYear = year.trim();
    const trimmedBio = bio.trim();

    if (trimmedName.length < 2) {
      setProfileFormError("Name must be at least 2 characters.");
      return;
    }
    if (!trimmedCourse || !trimmedYear) {
      setProfileFormError("Course and year are required.");
      return;
    }
    if (trimmedBio.length > 160) {
      setProfileFormError("Bio cannot exceed 160 characters.");
      return;
    }

    const formData = new FormData();
    formData.append("name", trimmedName);
    formData.append("course", trimmedCourse);
    formData.append("year", trimmedYear);
    formData.append("bio", trimmedBio);
    if (avatarFile) {
      formData.append("avatar", avatarFile);
    } else if (removeAvatar) {
      formData.append("removeAvatar", "true");
    }

    setProfileSaving(true);
    try {
      await onUpdateProfile(formData);
      setAvatarFile(null);
      setRemoveAvatar(false);
      setShowEditProfile(false);
    } catch (err) {
      logDevError("Update profile", err);
      if (err?.name === "ApiUnreachableError") {
        onApiUnreachable(getFriendlyError(err));
      } else {
        setProfileFormError(getFriendlyError(err));
      }
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleSavePassword(event) {
    event.preventDefault();
    setPasswordError("");

    if (!currentPassword || !newPassword) {
      setPasswordError("Please enter both your current and new password.");
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters.");
      return;
    }

    setPasswordSaving(true);
    try {
      await onChangePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setShowChangePassword(false);
    } catch (err) {
      logDevError("Change password", err);
      if (err?.name === "ApiUnreachableError") {
        onApiUnreachable(getFriendlyError(err));
      } else {
        setPasswordError(getFriendlyError(err));
      }
    } finally {
      setPasswordSaving(false);
    }
  }

  const activeCount = stats?.activePosts ?? activePosts.length;
  const archivedCount = stats?.archivedPosts ?? archivedPosts.length;
  const displayedPosts = activeTab === "active" ? activePosts : archivedPosts;

  return (
    <div className="profile-stack">
      <section className="card profile-header-card" aria-label="Student profile">
        {profileLoading ? (
          <div className="profile-skeleton" aria-busy="true">
            <div className="skeleton skeleton-avatar-lg" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        ) : profileError ? (
          <StatusCard compact error={profileError} onRetry={onRetryProfile} />
        ) : (
          <>
            <div className="profile-top">
              <Avatar name={user?.name} src={user?.avatar} size="lg" />
              <div className="profile-identity">
                <h1 className="profile-name">{user?.name}</h1>
                <p className="profile-meta">
                  {user?.course} · {user?.year}
                </p>
                {user?.createdAt ? (
                  <p className="profile-since">
                    Member since {formatMemberSince(user.createdAt)}
                  </p>
                ) : null}
              </div>
            </div>

            <p className={`profile-bio ${!user?.bio ? "muted" : ""}`}>
              {user?.bio || "No bio yet. Tap Edit Profile to introduce yourself."}
            </p>

            <div className="stats-grid">
              <div className="stat-box">
                <span className="stat-value">{stats.totalPosts}</span>
                <span className="stat-label">Total Posts</span>
              </div>
              <div className="stat-box">
                <span className="stat-value">{stats.archivedPosts}</span>
                <span className="stat-label">Archived Posts</span>
              </div>
            </div>

            <div className="profile-action-row">
              {user?.role === "admin" && onOpenAdmin ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!isOnline}
                  title={!isOnline ? "Unavailable while offline" : undefined}
                  onClick={onOpenAdmin}
                >
                  Admin Panel
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!isOnline}
                title={!isOnline ? "Unavailable while offline" : undefined}
                onClick={openEditForm}
              >
                {showEditProfile ? "Close Edit" : "Edit Profile"}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!isOnline}
                title={!isOnline ? "Unavailable while offline" : undefined}
                onClick={openPasswordForm}
              >
                {showChangePassword ? "Close Password" : "Change Password"}
              </button>
              {showInstallOption && onInstallApp ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onInstallApp}
                >
                  Install app
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-ghost-danger btn-sm"
                onClick={() => setLogoutModalOpen(true)}
              >
                Log out
              </button>
            </div>
          </>
        )}
      </section>

      {outboxItems.length > 0 ? (
        <section className="card" aria-label="Pending upload outbox">
          <div className="section-head" style={{ marginBottom: "10px" }}>
            <h2 className="section-subtitle" style={{ marginBottom: 0 }}>
              Upload Outbox ({outboxItems.length})
            </h2>
            {syncingOutbox ? (
              <span className="outbox-badge pending">Syncing...</span>
            ) : null}
          </div>

          <div className="outbox-list">
            {outboxItems.map((item) => {
              const isFailed = item.status === "failed";
              const isUploading = item.status === "uploading";
              return (
                <article key={item.id} className="outbox-item">
                  <div className="outbox-item-top">
                    <div className="outbox-item-meta">
                      <strong>{item.title}</strong>
                      <span className="muted">
                        {item.subject} · {item.type} · {item.fileName}
                        {item.fileSize ? ` (${formatBytes(item.fileSize)})` : ""}
                      </span>
                    </div>
                    <span
                      className={`outbox-badge ${
                        isFailed ? "failed" : "pending"
                      }`}
                    >
                      {isFailed
                        ? "Failed"
                        : isUploading
                          ? "Uploading..."
                          : "Pending upload"}
                    </span>
                  </div>

                  {isFailed && item.errorMessage ? (
                    <p className="outbox-error-text">
                      {getFriendlyError(item.errorMessage)}
                    </p>
                  ) : null}

                  <div className="outbox-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!isOnline || isUploading || syncingOutbox}
                      title={!isOnline ? "Waiting for connection" : "Retry upload"}
                      onClick={() => onRetryOutboxItem?.(item)}
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      disabled={isUploading}
                      onClick={() => onRemoveOutboxItem?.(item.id)}
                    >
                      Remove
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {showEditProfile && isOnline ? (
        <section className="card" aria-label="Edit profile">
          <h2 className="section-subtitle">Edit Profile</h2>

          {profileFormError ? (
            <div className="status-banner error compact" role="alert">
              <p className="status-text">{profileFormError}</p>
            </div>
          ) : null}

          <form className="form" onSubmit={handleSaveProfile} noValidate>
            <div className="avatar-upload-row">
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt="New avatar preview"
                  className="avatar avatar-img avatar-lg"
                />
              ) : (
                <Avatar
                  name={name || user?.name}
                  src={removeAvatar ? "" : user?.avatar}
                  size="lg"
                />
              )}
              <div className="avatar-upload-controls">
                <div className="profile-action-row">
                  <label className="btn btn-secondary btn-sm" htmlFor="avatar-file">
                    Upload Photo
                    <input
                      id="avatar-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleAvatarPick}
                      className="sr-only"
                    />
                  </label>
                  {avatarFile || (user?.avatar && !removeAvatar) ? (
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      onClick={() => {
                        setAvatarFile(null);
                        setRemoveAvatar(true);
                      }}
                    >
                      Remove Photo
                    </button>
                  ) : null}
                </div>
                <span className="muted">
                  {avatarFile
                    ? avatarFile.name
                    : removeAvatar
                      ? "Current photo will be removed on save"
                      : "JPG, PNG, WEBP (max 2MB)"}
                </span>
              </div>
            </div>

            <div className="field">
              <label htmlFor="edit-name">Full Name</label>
              <input
                id="edit-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                required
              />
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="edit-course">Course</label>
                <Combobox
                  id="edit-course"
                  name="course"
                  placeholder="e.g. B.Tech CSE"
                  value={course}
                  onChange={setCourse}
                  options={courseSuggestions}
                  maxLength={80}
                  ariaLabel="Course"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="edit-year">Year</label>
                <Select
                  id="edit-year"
                  name="year"
                  value={year}
                  onChange={setYear}
                  options={YEAR_OPTIONS}
                  ariaLabel="Year"
                  required
                />
              </div>
            </div>

            <div className="field">
              <div className="label-between">
                <label htmlFor="edit-bio">Bio</label>
                <span className="muted">{bio.length}/160</span>
              </div>
              <textarea
                id="edit-bio"
                rows={3}
                maxLength={160}
                placeholder="Tell classmates what subjects or notes you share..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowEditProfile(false)}
                disabled={profileSaving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={profileSaving}
              >
                {profileSaving ? "Saving..." : "Save Profile"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {showChangePassword && isOnline ? (
        <section className="card" aria-label="Change password">
          <h2 className="section-subtitle">Change Password</h2>

          {passwordError ? (
            <div className="status-banner error compact" role="alert">
              <p className="status-text">{passwordError}</p>
            </div>
          ) : null}

          <form className="form" onSubmit={handleSavePassword} noValidate>
            <div className="field">
              <label htmlFor="current-password">Current Password</label>
              <input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="new-password">New Password</label>
              <input
                id="new-password"
                type="password"
                placeholder="At least 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowChangePassword(false)}
                disabled={passwordSaving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={passwordSaving}
              >
                {passwordSaving ? "Updating..." : "Update Password"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <div className="segmented profile-tabs" role="tablist" aria-label="Profile post tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "active"}
          className={`segmented-btn ${activeTab === "active" ? "active" : ""}`}
          onClick={() => onTabChange("active")}
        >
          My Posts ({activeCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "archived"}
          className={`segmented-btn ${activeTab === "archived" ? "active" : ""}`}
          onClick={() => onTabChange("archived")}
        >
          Archived ({archivedCount})
        </button>
      </div>

      <FeedList
        posts={displayedPosts}
        loading={postsLoading}
        error={postsError}
        user={user}
        isOnline={isOnline}
        offlineIds={offlineIds}
        offlineProgressMap={offlineProgressMap}
        onRetry={onRetryPosts}
        onGoUpload={onGoUpload}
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
        emptyTitle={activeTab === "active" ? "No posts yet" : "Nothing archived"}
        emptyDescription={
          activeTab === "active"
            ? "Share your first notes or question paper with classmates."
            : "Posts you archive from the feed or My Posts will appear here."
        }
        showEmptyCta={activeTab === "active"}
      />

      <ConfirmModal
        open={logoutModalOpen}
        title="Log out of CampusNotes?"
        message="You will need to log back in to upload or manage your notes."
        confirmLabel="Log out"
        danger
        onConfirm={() => {
          setLogoutModalOpen(false);
          onLogout();
        }}
        onCancel={() => setLogoutModalOpen(false)}
      />
    </div>
  );
}
