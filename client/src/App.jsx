import { useCallback, useEffect, useRef, useState } from "react";
import {
  changeMyPassword,
  createPost,
  deletePost,
  fetchCurrentUser,
  fetchMyPosts,
  fetchMyProfile,
  fetchPosts,
  fetchUserProfile,
  getStoredToken,
  loginUser,
  setStoredToken,
  signupUser,
  toggleArchivePost,
  updateMyProfile,
  updatePost,
} from "./api/api.js";
import { checkApiHealth } from "./api/health.js";
import AuthForm from "./components/AuthForm.jsx";
import Avatar from "./components/Avatar.jsx";
import ConfirmModal from "./components/ConfirmModal.jsx";
import EditPostModal from "./components/EditPostModal.jsx";
import FeedList from "./components/FeedList.jsx";
import ProfilePage from "./components/ProfilePage.jsx";
import PublicProfilePage from "./components/PublicProfilePage.jsx";
import UploadForm from "./components/UploadForm.jsx";

function parseRoute(pathname) {
  if (pathname === "/profile") return { name: "profile" };
  if (pathname === "/upload") return { name: "upload" };
  if (pathname === "/login") return { name: "auth", mode: "login" };
  if (pathname === "/signup") return { name: "auth", mode: "signup" };
  const userMatch = pathname.match(/^\/user\/([^/]+)$/);
  if (userMatch) {
    return { name: "public-profile", userId: decodeURIComponent(userMatch[1]) };
  }
  return { name: "feed" };
}

function sortNewestFirst(list) {
  return [...list].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function replacePostInList(list, updatedPost) {
  return list.map((item) => (item.id === updatedPost.id ? updatedPost : item));
}

function removePostFromList(list, postId) {
  return list.filter((item) => item.id !== postId);
}

export default function App() {
  const [apiStatus, setApiStatus] = useState({
    checking: true,
    reachable: true,
    healthy: false,
    message: "",
  });

  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [pendingPath, setPendingPath] = useState("");
  const [authPrompt, setAuthPrompt] = useState("");

  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [posts, setPosts] = useState([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [postsError, setPostsError] = useState("");

  // Own profile header & tab state (kept separate so tab switching never refetches header)
  const [profileStats, setProfileStats] = useState({
    totalPosts: 0,
    archivedPosts: 0,
    activePosts: 0,
  });
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");

  const [profileTab, setProfileTab] = useState("active"); // "active" | "archived"
  const [myActivePosts, setMyActivePosts] = useState([]);
  const [myArchivedPosts, setMyArchivedPosts] = useState([]);
  const [myPostsLoading, setMyPostsLoading] = useState(false);
  const [myPostsError, setMyPostsError] = useState("");

  // Public profile state (/user/:id)
  const [publicUser, setPublicUser] = useState(null);
  const [publicPosts, setPublicPosts] = useState([]);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState("");

  // Post management modals & toast
  const [editingPost, setEditingPost] = useState(null);
  const [deletingPost, setDeletingPost] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [toast, setToast] = useState(null);

  // Request sequence guards prevent stale async completions without creating fetch loops
  const profileReqIdRef = useRef(0);
  const myPostsReqIdRef = useRef(0);
  const publicReqIdRef = useRef(0);

  const userId = user?.id || "";
  const routeName = route.name;
  const publicUserId = route.name === "public-profile" ? route.userId : "";

  const showToast = useCallback((message, type = "success") => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const navigate = useCallback((path, options = {}) => {
    const { replace = false } = options;
    if (window.location.pathname !== path) {
      if (replace) {
        window.history.replaceState({}, "", path);
      } else {
        window.history.pushState({}, "", path);
      }
    }
    setRoute(parseRoute(path));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    function handlePopState() {
      setRoute(parseRoute(window.location.pathname));
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const markApiUnreachable = useCallback((message) => {
    setApiStatus({
      checking: false,
      reachable: false,
      healthy: false,
      message,
    });
  }, []);

  const loadFeed = useCallback(async () => {
    setPostsLoading(true);
    setPostsError("");
    try {
      const data = await fetchPosts();
      setPosts(data.posts || []);
    } catch (err) {
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(err.message);
      } else {
        setPostsError(err?.message || "Failed to load posts.");
      }
    } finally {
      setPostsLoading(false);
    }
  }, [markApiUnreachable]);

  const loadProfileHeader = useCallback(async () => {
    const reqId = ++profileReqIdRef.current;
    setProfileLoading(true);
    setProfileError("");
    try {
      const meData = await fetchMyProfile();
      if (reqId !== profileReqIdRef.current) return;
      setUser(meData.user);
      setProfileStats(
        meData.stats || {
          totalPosts: 0,
          archivedPosts: 0,
          activePosts: 0,
        }
      );
    } catch (err) {
      if (reqId !== profileReqIdRef.current) return;
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(err.message);
      } else {
        setProfileError(err?.message || "Failed to load profile header.");
      }
    } finally {
      if (reqId === profileReqIdRef.current) {
        setProfileLoading(false);
      }
    }
  }, [markApiUnreachable]);

  const loadProfilePosts = useCallback(
    async (status) => {
      const reqId = ++myPostsReqIdRef.current;
      setMyPostsLoading(true);
      setMyPostsError("");
      try {
        const data = await fetchMyPosts(status);
        if (reqId !== myPostsReqIdRef.current) return;
        if (status === "archived") {
          setMyArchivedPosts(data.posts || []);
        } else {
          setMyActivePosts(data.posts || []);
        }
      } catch (err) {
        if (reqId !== myPostsReqIdRef.current) return;
        if (err?.name === "ApiUnreachableError") {
          markApiUnreachable(err.message);
        } else {
          setMyPostsError(err?.message || "Failed to load your posts.");
        }
      } finally {
        if (reqId === myPostsReqIdRef.current) {
          setMyPostsLoading(false);
        }
      }
    },
    [markApiUnreachable]
  );

  const loadPublicProfileData = useCallback(
    async (targetUserId) => {
      const reqId = ++publicReqIdRef.current;
      setPublicLoading(true);
      setPublicError("");
      try {
        const data = await fetchUserProfile(targetUserId);
        if (reqId !== publicReqIdRef.current) return;
        setPublicUser(data.user);
        setPublicPosts(data.posts || []);
      } catch (err) {
        if (reqId !== publicReqIdRef.current) return;
        if (err?.name === "ApiUnreachableError") {
          markApiUnreachable(err.message);
        } else {
          setPublicError(err?.message || "Failed to load student profile.");
        }
      } finally {
        if (reqId === publicReqIdRef.current) {
          setPublicLoading(false);
        }
      }
    },
    [markApiUnreachable]
  );

  const initializeApp = useCallback(async () => {
    setApiStatus((prev) => ({ ...prev, checking: true }));
    const health = await checkApiHealth();

    setApiStatus({
      checking: false,
      reachable: health.reachable,
      healthy: health.healthy,
      message: health.message,
    });

    if (!health.reachable || !health.healthy) {
      setAuthChecking(false);
      setPostsLoading(false);
      return;
    }

    const token = getStoredToken();
    if (token) {
      setAuthChecking(true);
      try {
        const me = await fetchCurrentUser();
        setUser(me.user);
      } catch (err) {
        if (err?.name === "ApiUnreachableError") {
          markApiUnreachable(err.message);
          setAuthChecking(false);
          return;
        }
        setStoredToken("");
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    } else {
      setAuthChecking(false);
    }

    await loadFeed();
  }, [loadFeed, markApiUnreachable]);

  useEffect(() => {
    initializeApp();
  }, [initializeApp]);

  // Fetch profile header ONLY when entering /profile for a user ID (never on tab switch or user object mutation)
  useEffect(() => {
    if (apiStatus.checking || authChecking || !apiStatus.healthy) return undefined;
    if (routeName !== "profile" || !userId) return undefined;

    loadProfileHeader();
    return () => {
      profileReqIdRef.current += 1;
    };
  }, [
    routeName,
    userId,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadProfileHeader,
  ]);

  // Fetch posts for the currently selected profile tab independently from the profile header
  useEffect(() => {
    if (apiStatus.checking || authChecking || !apiStatus.healthy) return undefined;
    if (routeName !== "profile" || !userId) return undefined;

    loadProfilePosts(profileTab);
    return () => {
      myPostsReqIdRef.current += 1;
    };
  }, [
    routeName,
    userId,
    profileTab,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadProfilePosts,
  ]);

  // Fetch public profile when visiting /user/:id
  useEffect(() => {
    if (apiStatus.checking || authChecking || !apiStatus.healthy) return undefined;
    if (routeName !== "public-profile" || !userId || !publicUserId) {
      return undefined;
    }

    loadPublicProfileData(publicUserId);
    return () => {
      publicReqIdRef.current += 1;
    };
  }, [
    routeName,
    publicUserId,
    userId,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadPublicProfileData,
  ]);

  function openAuth(mode = "login", prompt = "", afterPath = "") {
    setAuthPrompt(prompt);
    if (afterPath) setPendingPath(afterPath);
    navigate(mode === "signup" ? "/signup" : "/login");
  }

  function handleOpenUpload() {
    if (!user) {
      openAuth(
        "login",
        "Please log in or sign up to upload study materials.",
        "/upload"
      );
      return;
    }
    navigate("/upload");
  }

  function handleOpenProfile() {
    if (!user) {
      openAuth(
        "login",
        "Please log in or sign up to view your profile.",
        "/profile"
      );
      return;
    }
    navigate("/profile");
  }

  function handleOpenPublicUser(targetId) {
    if (!targetId) return;
    if (!user) {
      openAuth(
        "login",
        "Please log in to view this student's profile.",
        `/user/${targetId}`
      );
      return;
    }
    if (String(targetId) === String(user.id)) {
      navigate("/profile");
      return;
    }
    navigate(`/user/${targetId}`);
  }

  function handleAuthSuccess(token, authenticatedUser, mode) {
    setStoredToken(token);
    setUser(authenticatedUser);
    setAuthPrompt("");
    const currentPath =
      route.name === "profile" ||
      route.name === "upload" ||
      route.name === "public-profile"
        ? window.location.pathname
        : "/";
    const target = pendingPath || currentPath;
    setPendingPath("");
    navigate(target, { replace: true });
    showToast(
      mode === "signup"
        ? `Welcome to CampusNotes, ${authenticatedUser.name}!`
        : `Welcome back, ${authenticatedUser.name}!`
    );
  }

  function handleLogout() {
    setStoredToken("");
    setUser(null);
    setProfileTab("active");
    setMyActivePosts([]);
    setMyArchivedPosts([]);
    setProfileStats({ totalPosts: 0, archivedPosts: 0, activePosts: 0 });
    setProfileError("");
    setMyPostsError("");
    navigate("/", { replace: true });
    showToast("You have been logged out.");
  }

  function handleUploaded(newPost) {
    setPosts((prev) => [newPost, ...prev]);
    setMyActivePosts((prev) => [newPost, ...prev]);
    setProfileStats((prev) => ({
      ...prev,
      totalPosts: prev.totalPosts + 1,
      activePosts: prev.activePosts + 1,
    }));
    navigate("/");
    showToast("Your material is now live on the feed!");
  }

  async function handleUpdateProfile(formData) {
    const data = await updateMyProfile(formData);
    const updatedUser = data.user;
    setUser(updatedUser);

    const syncUploader = (list) =>
      list.map((p) =>
        String(p.uploader?.id) === String(updatedUser.id)
          ? {
              ...p,
              uploader: {
                ...p.uploader,
                name: updatedUser.name,
                course: updatedUser.course,
                year: updatedUser.year,
                avatar: updatedUser.avatar,
              },
            }
          : p
      );

    setPosts(syncUploader);
    setMyActivePosts(syncUploader);
    setMyArchivedPosts(syncUploader);
    showToast("Profile updated!");
  }

  async function handleChangePassword(payload) {
    await changeMyPassword(payload);
    showToast("Password updated successfully!");
  }

  async function handleEditPostSave(post, payload) {
    const snapshot = {
      feed: posts,
      active: myActivePosts,
      archived: myArchivedPosts,
      pub: publicPosts,
    };

    const optimisticPost = {
      ...post,
      title: payload.title,
      subject: payload.subject,
      type: payload.type,
      tags: payload.tags.length > 0 ? payload.tags : post.tags,
    };

    setPosts((prev) => replacePostInList(prev, optimisticPost));
    setMyActivePosts((prev) => replacePostInList(prev, optimisticPost));
    setMyArchivedPosts((prev) => replacePostInList(prev, optimisticPost));
    setPublicPosts((prev) => replacePostInList(prev, optimisticPost));
    setEditingPost(null);

    try {
      const data = await updatePost(post.id, payload);
      const saved = data.post;
      setPosts((prev) => replacePostInList(prev, saved));
      setMyActivePosts((prev) => replacePostInList(prev, saved));
      setMyArchivedPosts((prev) => replacePostInList(prev, saved));
      setPublicPosts((prev) => replacePostInList(prev, saved));
      showToast("Post updated!");
    } catch (err) {
      setPosts(snapshot.feed);
      setMyActivePosts(snapshot.active);
      setMyArchivedPosts(snapshot.archived);
      setPublicPosts(snapshot.pub);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(err.message);
      } else {
        showToast(err?.message || "Failed to update post.", "error");
      }
    }
  }

  async function handleToggleArchive(post) {
    const snapshot = {
      feed: posts,
      active: myActivePosts,
      archived: myArchivedPosts,
      pub: publicPosts,
      stats: profileStats,
    };

    const archiving = !post.isArchived;
    const optimisticPost = { ...post, isArchived: archiving };

    if (archiving) {
      setPosts((prev) => removePostFromList(prev, post.id));
      setMyActivePosts((prev) => removePostFromList(prev, post.id));
      setPublicPosts((prev) => removePostFromList(prev, post.id));
      setMyArchivedPosts((prev) => sortNewestFirst([optimisticPost, ...prev]));
      setProfileStats((prev) => ({
        ...prev,
        archivedPosts: prev.archivedPosts + 1,
        activePosts: Math.max(0, prev.activePosts - 1),
      }));
    } else {
      setMyArchivedPosts((prev) => removePostFromList(prev, post.id));
      setMyActivePosts((prev) => sortNewestFirst([optimisticPost, ...prev]));
      setPosts((prev) => sortNewestFirst([optimisticPost, ...prev]));
      setProfileStats((prev) => ({
        ...prev,
        archivedPosts: Math.max(0, prev.archivedPosts - 1),
        activePosts: prev.activePosts + 1,
      }));
    }

    try {
      const data = await toggleArchivePost(post.id);
      const saved = data.post;
      if (saved.isArchived) {
        setMyArchivedPosts((prev) => replacePostInList(prev, saved));
      } else {
        setMyActivePosts((prev) => replacePostInList(prev, saved));
        setPosts((prev) => replacePostInList(prev, saved));
      }
      showToast(
        saved.isArchived ? "Post moved to archive." : "Post restored to feed!"
      );
    } catch (err) {
      setPosts(snapshot.feed);
      setMyActivePosts(snapshot.active);
      setMyArchivedPosts(snapshot.archived);
      setPublicPosts(snapshot.pub);
      setProfileStats(snapshot.stats);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(err.message);
      } else {
        showToast(err?.message || "Could not update archive status.", "error");
      }
    }
  }

  async function handleConfirmDelete() {
    if (!deletingPost) return;
    const post = deletingPost;
    const snapshot = {
      feed: posts,
      active: myActivePosts,
      archived: myArchivedPosts,
      pub: publicPosts,
      stats: profileStats,
    };

    setDeleteLoading(true);
    setDeletingPost(null);

    setPosts((prev) => removePostFromList(prev, post.id));
    setMyActivePosts((prev) => removePostFromList(prev, post.id));
    setMyArchivedPosts((prev) => removePostFromList(prev, post.id));
    setPublicPosts((prev) => removePostFromList(prev, post.id));
    setProfileStats((prev) => ({
      totalPosts: Math.max(0, prev.totalPosts - 1),
      archivedPosts: post.isArchived
        ? Math.max(0, prev.archivedPosts - 1)
        : prev.archivedPosts,
      activePosts: !post.isArchived
        ? Math.max(0, prev.activePosts - 1)
        : prev.activePosts,
    }));

    try {
      await deletePost(post.id);
      showToast("Post deleted permanently.");
    } catch (err) {
      setPosts(snapshot.feed);
      setMyActivePosts(snapshot.active);
      setMyArchivedPosts(snapshot.archived);
      setPublicPosts(snapshot.pub);
      setProfileStats(snapshot.stats);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(err.message);
      } else {
        showToast(err?.message || "Failed to delete post.", "error");
      }
    } finally {
      setDeleteLoading(false);
    }
  }

  const isUnavailable =
    !apiStatus.checking && (!apiStatus.reachable || !apiStatus.healthy);

  const showAuthScreen =
    route.name === "auth" ||
    ((route.name === "upload" ||
      route.name === "profile" ||
      route.name === "public-profile") &&
      !user);

  const authMode = route.name === "auth" ? route.mode : "login";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => navigate("/")}
          >
            <span className="brand-badge">CN</span>
            <span className="brand-text">CampusNotes</span>
          </button>

          <div className="topbar-actions">
            {user ? (
              <button
                type="button"
                className="user-pill-btn"
                onClick={handleOpenProfile}
                title={`${user.course} · ${user.year}`}
              >
                <Avatar name={user.name} src={user.avatar} size="sm" />
                <span>{user.name.split(" ")[0]}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => openAuth("login")}
                >
                  Log in
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => openAuth("signup")}
                >
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="container">
        {toast ? (
          <div
            className={`toast-banner ${toast.type === "error" ? "error" : ""}`}
            role="status"
          >
            <span>{toast.message}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        ) : null}

        {apiStatus.checking || authChecking ? (
          <div className="card loading-panel">
            <div className="spinner" aria-hidden="true" />
            <p className="status-title">Loading CampusNotes...</p>
            <p className="muted">Connecting to the college notes feed</p>
          </div>
        ) : isUnavailable ? (
          <div className="status-banner error" role="alert">
            <h1 className="status-title">
              {apiStatus.reachable ? "Database Unavailable" : "API Unreachable"}
            </h1>
            <p className="status-text">{apiStatus.message}</p>
            <div style={{ marginTop: "14px" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={initializeApp}
              >
                Retry Connection
              </button>
            </div>
          </div>
        ) : showAuthScreen ? (
          <AuthForm
            key={authMode}
            initialMode={authMode}
            promptMessage={
              authPrompt ||
              (route.name === "profile"
                ? "Log in or sign up to view your profile."
                : route.name === "upload"
                  ? "Log in or sign up to upload study materials."
                  : route.name === "public-profile"
                    ? "Log in to view this student's profile."
                    : "")
            }
            onAuthSuccess={handleAuthSuccess}
            onApiUnreachable={markApiUnreachable}
            signupFn={signupUser}
            loginFn={loginUser}
          />
        ) : route.name === "upload" && user ? (
          <UploadForm
            user={user}
            onUploaded={handleUploaded}
            onCancel={() => navigate("/")}
            onApiUnreachable={markApiUnreachable}
            createPostFn={createPost}
          />
        ) : route.name === "profile" && user ? (
          <ProfilePage
            user={user}
            stats={profileStats}
            profileLoading={profileLoading}
            profileError={profileError}
            onRetryProfile={loadProfileHeader}
            activeTab={profileTab}
            onTabChange={setProfileTab}
            activePosts={myActivePosts}
            archivedPosts={myArchivedPosts}
            postsLoading={myPostsLoading}
            postsError={myPostsError}
            onRetryPosts={() => loadProfilePosts(profileTab)}
            onUpdateProfile={handleUpdateProfile}
            onChangePassword={handleChangePassword}
            onOpenUser={handleOpenPublicUser}
            onEditPost={(post) => setEditingPost(post)}
            onArchivePost={handleToggleArchive}
            onDeletePost={(post) => setDeletingPost(post)}
            onGoUpload={handleOpenUpload}
            onLogout={handleLogout}
            onApiUnreachable={markApiUnreachable}
          />
        ) : route.name === "public-profile" && user ? (
          <PublicProfilePage
            profileUser={publicUser}
            posts={publicPosts}
            loading={publicLoading}
            error={publicError}
            currentUser={user}
            onBack={() => navigate("/")}
            onRetry={() => loadPublicProfileData(route.userId)}
            onOpenUser={handleOpenPublicUser}
            onEditPost={(post) => setEditingPost(post)}
            onArchivePost={handleToggleArchive}
            onDeletePost={(post) => setDeletingPost(post)}
          />
        ) : (
          <>
            {!user ? (
              <div className="welcome-strip">
                <div>
                  <strong>Share &amp; discover campus notes</strong>
                  <p className="muted">
                    Log in or sign up to post lecture notes and question papers.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => openAuth("signup")}
                >
                  Join Now
                </button>
              </div>
            ) : (
              <div className="composer-strip">
                <div>
                  <strong>Hi, {user.name.split(" ")[0]}</strong>
                  <span className="muted">
                    {" "}
                    · {user.course} ({user.year})
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleOpenUpload}
                >
                  + Upload Note
                </button>
              </div>
            )}

            <FeedList
              posts={posts}
              loading={postsLoading}
              error={postsError}
              user={user}
              onRetry={loadFeed}
              onGoUpload={handleOpenUpload}
              onGoAuth={() => openAuth("signup")}
              onOpenUser={handleOpenPublicUser}
              onEditPost={(post) => setEditingPost(post)}
              onArchivePost={handleToggleArchive}
              onDeletePost={(post) => setDeletingPost(post)}
            />
          </>
        )}
      </main>

      {!isUnavailable && !apiStatus.checking ? (
        <nav className="bottom-nav" aria-label="Primary navigation">
          <div className="bottom-nav-inner">
            <button
              type="button"
              className={`nav-tab ${route.name === "feed" ? "active" : ""}`}
              onClick={() => navigate("/")}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
              <span>Feed</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${route.name === "upload" ? "active" : ""}`}
              onClick={handleOpenUpload}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="18" height="18" rx="4" />
                <line x1="12" y1="8" x2="12" y2="16" />
                <line x1="8" y1="12" x2="16" y2="12" />
              </svg>
              <span>Upload</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${
                route.name === "profile" || route.name === "auth" ? "active" : ""
              }`}
              onClick={handleOpenProfile}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span>Profile</span>
            </button>
          </div>
        </nav>
      ) : null}

      <EditPostModal
        post={editingPost}
        onSave={handleEditPostSave}
        onCancel={() => setEditingPost(null)}
      />

      <ConfirmModal
        open={Boolean(deletingPost)}
        title="Delete Post?"
        message="This cannot be undone. The post and its uploaded file will be permanently removed."
        confirmLabel="Delete"
        danger
        loading={deleteLoading}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingPost(null)}
      />
    </div>
  );
}
