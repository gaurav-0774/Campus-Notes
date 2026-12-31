import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addPostComment,
  changeMyPassword,
  createPost,
  deleteComment,
  deletePost,
  deleteStory,
  deleteStoryReply,
  downloadPostBlobWithProgress,
  fetchCurrentUser,
  fetchMyPosts,
  fetchMyProfile,
  fetchPostById,
  fetchPostComments,
  fetchPosts,
  fetchSavedPosts,
  fetchStoriesFeed,
  fetchUserProfile,
  getStoredToken,
  getStoredUser,
  loginUser,
  markStoryViewed,
  replyToStory,
  reportComment,
  reportPost,
  reportStory,
  reportStoryReply,
  setStoredToken,
  setStoredUser,
  signupUser,
  subscribeAuthExpired,
  subscribeServerWaking,
  toggleArchivePost,
  toggleLikePost,
  toggleLikeStory,
  toggleSavePost,
  updateMyProfile,
  updatePost,
} from "./api/api.js";
import { warmBackend } from "./api/health.js";
import AdminPage from "./components/AdminPage.jsx";
import AuthForm from "./components/AuthForm.jsx";
import Avatar from "./components/Avatar.jsx";
import CommentSheet from "./components/CommentSheet.jsx";
import ConfirmModal from "./components/ConfirmModal.jsx";
import CreateStoryModal from "./components/CreateStoryModal.jsx";
import EditPostModal from "./components/EditPostModal.jsx";
import FeedControls from "./components/FeedControls.jsx";
import FeedList from "./components/FeedList.jsx";
import OfflinePage from "./components/OfflinePage.jsx";
import PostDetailPage from "./components/PostDetailPage.jsx";
import ProfilePage from "./components/ProfilePage.jsx";
import PublicProfilePage from "./components/PublicProfilePage.jsx";
import PwaPrompts from "./components/PwaPrompts.jsx";
import ReportModal from "./components/ReportModal.jsx";
import SavedPage from "./components/SavedPage.jsx";
import StatusCard from "./components/StatusCard.jsx";
import StoryBar from "./components/StoryBar.jsx";
import StoryViewer from "./components/StoryViewer.jsx";
import UploadForm from "./components/UploadForm.jsx";
import {
  FRIENDLY_AUTH_MESSAGE,
  FRIENDLY_GENERIC_MESSAGE,
  FRIENDLY_GENERIC_TITLE,
  FRIENDLY_NOT_FOUND_MESSAGE,
  FRIENDLY_NOT_FOUND_TITLE,
  FRIENDLY_OFFLINE_BANNER,
  getFriendlyError,
  getFriendlyErrorMeta,
  logDevError,
} from "./utils/errors.js";
import {
  configureNativeShell,
  exitNativeApp,
  initializeNativeUpdater,
  registerAndroidBackHandler,
} from "./utils/native.js";
import { usePwaInstall } from "./utils/usePwaInstall.js";
import {
  addOutboxItem,
  clearOfflinePosts,
  getCachedFeedPages,
  getCachedPostDetail,
  getOfflinePost,
  getOfflinePosts,
  getOfflineStorageStats,
  getOutboxItems,
  removeOfflinePost,
  removeOutboxItem,
  removePostFromCaches,
  saveFeedCachePage,
  saveOfflinePost,
  savePostDetailCache,
  updateOutboxItem,
} from "./utils/offlineDb.js";

function parseRoute(pathname) {
  const cleanPath =
    pathname && pathname.length > 1
      ? pathname.replace(/\/+$/, "")
      : pathname || "/";

  if (cleanPath === "/" || cleanPath === "") return { name: "feed" };
  if (cleanPath === "/profile") return { name: "profile" };
  if (cleanPath === "/admin") return { name: "admin" };
  if (cleanPath === "/saved") return { name: "saved" };
  if (cleanPath === "/offline") return { name: "offline" };
  if (cleanPath === "/upload") return { name: "upload" };
  if (cleanPath === "/login") return { name: "auth", mode: "login" };
  if (cleanPath === "/signup") return { name: "auth", mode: "signup" };
  const userMatch = cleanPath.match(/^\/user\/([^/]+)$/);
  if (userMatch) {
    return { name: "public-profile", userId: decodeURIComponent(userMatch[1]) };
  }
  const postMatch = cleanPath.match(/^\/post\/([^/]+)$/);
  if (postMatch) {
    return { name: "post-detail", postId: decodeURIComponent(postMatch[1]) };
  }
  return { name: "not-found" };
}

function sortNewestFirst(list) {
  return [...list].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function replacePostInList(list, updatedPost) {
  return list.map((item) => (item.id === updatedPost.id ? updatedPost : item));
}

function updatePostInList(list, postId, updater) {
  return list.map((item) => (item.id === postId ? updater(item) : item));
}

function removePostFromList(list, postId) {
  return list.filter((item) => item.id !== postId);
}

function filterOfflinePostsLocally(list, { search, activeFilters, activeSort }) {
  let result = (list || []).filter((post) => !post.isArchived);
  if (activeFilters?.type) {
    result = result.filter((p) => p.type === activeFilters.type);
  }
  if (activeFilters?.course) {
    const c = activeFilters.course.toLowerCase();
    result = result.filter((p) => (p.course || "").toLowerCase() === c);
  }
  if (activeFilters?.year) {
    const y = activeFilters.year.toLowerCase();
    result = result.filter((p) => (p.year || "").toLowerCase() === y);
  }
  if (activeFilters?.subject) {
    const s = activeFilters.subject.toLowerCase();
    result = result.filter((p) => (p.subject || "").toLowerCase() === s);
  }
  if (search) {
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
    result = result.filter((p) => {
      const hay = [p.title, p.subject, ...(p.tags || [])]
        .join(" ")
        .toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }
  if (activeSort === "likes") {
    return [...result].sort((a, b) => (b.likesCount ?? 0) - (a.likesCount ?? 0));
  }
  return sortNewestFirst(result);
}

export default function App() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  const [apiStatus, setApiStatus] = useState({
    checking: false,
    reachable: true,
    healthy: true,
    message: "",
  });
  const [isServerWaking, setIsServerWaking] = useState(false);

  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [pendingPath, setPendingPath] = useState("");
  const [authPrompt, setAuthPrompt] = useState("");

  const [user, setUser] = useState(() => getStoredUser());
  const [authChecking, setAuthChecking] = useState(true);

  // Feed discovery state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filters, setFilters] = useState({
    type: "",
    course: "",
    year: "",
    subject: "",
  });
  const [sort, setSort] = useState("newest");
  const [filterOptions, setFilterOptions] = useState({
    courses: [],
    subjects: [],
    years: [],
  });
  const [posts, setPosts] = useState([]);
  const [feedPage, setFeedPage] = useState(1);
  const [feedTotal, setFeedTotal] = useState(0);
  const [feedHasMore, setFeedHasMore] = useState(false);
  const [postsLoading, setPostsLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [postsError, setPostsError] = useState(null);

  // Saved posts state
  const [savedPosts, setSavedPosts] = useState([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState(null);

  // Offline reading library state
  const [offlineItems, setOfflineItems] = useState([]);
  const [offlineStats, setOfflineStats] = useState({
    count: 0,
    totalBytes: 0,
    quotaBytes: null,
    usageBytes: null,
  });
  const [offlineLoading, setOfflineLoading] = useState(true);
  const [selectedOfflinePostId, setSelectedOfflinePostId] = useState("");
  const [offlineProgressMap, setOfflineProgressMap] = useState({});

  // Offline upload outbox state
  const [outboxItems, setOutboxItems] = useState([]);
  const [syncingOutbox, setSyncingOutbox] = useState(false);

  // Own profile header & tab state
  const [profileStats, setProfileStats] = useState({
    totalPosts: 0,
    archivedPosts: 0,
    activePosts: 0,
  });
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [profileTab, setProfileTab] = useState("active");
  const [myActivePosts, setMyActivePosts] = useState([]);
  const [myArchivedPosts, setMyArchivedPosts] = useState([]);
  const [myPostsLoading, setMyPostsLoading] = useState(false);
  const [myPostsError, setMyPostsError] = useState(null);

  // Public profile state (/user/:id)
  const [publicUser, setPublicUser] = useState(null);
  const [publicPosts, setPublicPosts] = useState([]);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState(null);

  // Post detail state (/post/:id)
  const [detailPost, setDetailPost] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  // Comments bottom sheet state (usable on feed, saved, profile, and post detail without reloading)
  const [commentSheetPost, setCommentSheetPost] = useState(null);
  const [sheetComments, setSheetComments] = useState([]);
  const [sheetCommentsLoading, setSheetCommentsLoading] = useState(false);
  const [sheetCommentsError, setSheetCommentsError] = useState(null);

  // Stories state (strictly in-memory: never cached in Service Worker or IndexedDB)
  const [storyGroups, setStoryGroups] = useState([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
  const [storiesError, setStoriesError] = useState(null);
  const [myActiveStoriesCount, setMyActiveStoriesCount] = useState(0);
  const [myUnreadRepliesCount, setMyUnreadRepliesCount] = useState(0);
  const [storyDailyLimit, setStoryDailyLimit] = useState(5);
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [storyViewerState, setStoryViewerState] = useState({
    open: false,
    groupIndex: 0,
    storyIndex: 0,
  });
  const [deletingStory, setDeletingStory] = useState(null);
  const [deleteStoryLoading, setDeleteStoryLoading] = useState(false);
  const [deletingStoryReply, setDeletingStoryReply] = useState(null);
  const [deleteStoryReplyLoading, setDeleteStoryReplyLoading] = useState(false);
  const [lastDeletedReplyId, setLastDeletedReplyId] = useState("");
  const storyOverlayCloseRef = useRef(null);
  const storyOverlayOpenRef = useRef(false);

  // Modals & toast
  const [editingPost, setEditingPost] = useState(null);
  const [deletingPost, setDeletingPost] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const feedReqIdRef = useRef(0);
  const storiesReqIdRef = useRef(0);
  const storyLikeSeqRef = useRef(new Map());
  const savedReqIdRef = useRef(0);
  const profileReqIdRef = useRef(0);
  const myPostsReqIdRef = useRef(0);
  const publicReqIdRef = useRef(0);
  const detailReqIdRef = useRef(0);
  const commentSheetReqIdRef = useRef(0);
  const syncingOutboxRef = useRef(false);
  const hasWarmedRef = useRef(false);

  const pwaInstall = usePwaInstall();

  const userId = user?.id || "";
  const routeName = route.name;
  const publicUserId = route.name === "public-profile" ? route.userId : "";
  const detailPostId = route.name === "post-detail" ? route.postId : "";

  const offlineIds = useMemo(
    () => new Set(offlineItems.map((item) => String(item.id))),
    [offlineItems]
  );

  const showToast = useCallback((message, type = "success") => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    return subscribeServerWaking(setIsServerWaking);
  }, []);

  useEffect(() => {
    return subscribeAuthExpired((message) => {
      setUser(null);
      setSavedPosts([]);
      setMyActivePosts([]);
      setMyArchivedPosts([]);
      setProfileStats({ totalPosts: 0, archivedPosts: 0, activePosts: 0 });
      setCommentSheetPost(null);
      setStoryGroups([]);
      setMyActiveStoriesCount(0);
      setMyUnreadRepliesCount(0);
      setCreateStoryOpen(false);
      setStoryViewerState({ open: false, groupIndex: 0, storyIndex: 0 });
      setDeletingStory(null);
      setDeletingStoryReply(null);
      setEditingPost(null);
      setDeletingPost(null);
      setReportTarget(null);
      const friendlyMsg = message || FRIENDLY_AUTH_MESSAGE;
      setAuthPrompt(friendlyMsg);
      setToast({ message: friendlyMsg, type: "error" });
      if (window.location.pathname !== "/login") {
        window.history.pushState({}, "", "/login");
        setRoute({ name: "auth", mode: "login" });
      }
    });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Configure native Android status bar, splash screen, toast bridge, and back button
  const nativeBackStateRef = useRef({
    editingPost: null,
    deletingPost: null,
    deletingStory: null,
    deletingStoryReply: null,
    reportTarget: null,
    createStoryOpen: false,
    storyViewerOpen: false,
    commentSheetPost: null,
    routeName: "feed",
  });
  nativeBackStateRef.current = {
    editingPost,
    deletingPost,
    deletingStory,
    deletingStoryReply,
    reportTarget,
    createStoryOpen,
    storyViewerOpen: storyViewerState.open,
    commentSheetPost,
    routeName,
  };

  useEffect(() => {
    configureNativeShell();

    const removeUpdaterListener = initializeNativeUpdater({
      onAppUpdated: () => showToast("App updated"),
    });

    function handleToastEvent(event) {
      const msg = event?.detail?.message;
      const type = event?.detail?.type || "success";
      if (msg) showToast(msg, type);
    }

    window.addEventListener("campusnotes:toast", handleToastEvent);
    const removeBackListener = registerAndroidBackHandler((canGoBack) => {
      const current = nativeBackStateRef.current;
      if (current.editingPost) {
        setEditingPost(null);
        return;
      }
      if (current.deletingPost) {
        setDeletingPost(null);
        return;
      }
      if (current.deletingStory) {
        setDeletingStory(null);
        return;
      }
      if (current.deletingStoryReply) {
        setDeletingStoryReply(null);
        return;
      }
      if (current.reportTarget) {
        setReportTarget(null);
        return;
      }
      if (current.createStoryOpen) {
        setCreateStoryOpen(false);
        return;
      }
      if (current.storyViewerOpen) {
        if (storyOverlayOpenRef.current && storyOverlayCloseRef.current?.()) {
          return;
        }
        setStoryViewerState({ open: false, groupIndex: 0, storyIndex: 0 });
        return;
      }
      if (current.commentSheetPost) {
        commentSheetReqIdRef.current += 1;
        setCommentSheetPost(null);
        return;
      }
      if (current.routeName !== "feed") {
        if (canGoBack && window.history.length > 1) {
          window.history.back();
        } else {
          setRoute({ name: "feed" });
          window.history.replaceState({}, "", "/");
        }
        return;
      }
      exitNativeApp();
    });

    return () => {
      window.removeEventListener("campusnotes:toast", handleToastEvent);
      removeBackListener();
      removeUpdaterListener();
    };
  }, [showToast]);

  // 400ms debounce for feed search bar
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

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

  const refreshOfflineLibrary = useCallback(async () => {
    setOfflineLoading(true);
    try {
      const [items, stats] = await Promise.all([
        getOfflinePosts(),
        getOfflineStorageStats(),
      ]);
      setOfflineItems(items);
      setOfflineStats(stats);
    } catch {
      // Keep previous list if IndexedDB read fails
    } finally {
      setOfflineLoading(false);
    }
  }, []);

  const refreshOutbox = useCallback(async (uid) => {
    if (!uid) {
      setOutboxItems([]);
      return [];
    }
    try {
      const items = await getOutboxItems(uid);
      setOutboxItems(items);
      return items;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    refreshOfflineLibrary();
  }, [refreshOfflineLibrary]);

  useEffect(() => {
    refreshOutbox(userId);
  }, [userId, refreshOutbox]);

  const markApiUnreachable = useCallback((message) => {
    setApiStatus({
      checking: false,
      reachable: false,
      healthy: false,
      message,
    });
  }, []);

  const loadStories = useCallback(async ({ silent = false } = {}) => {
    if (!userId || !navigator.onLine) {
      setStoriesLoading(false);
      setStoriesError(null);
      return;
    }

    const reqId = ++storiesReqIdRef.current;
    if (!silent) {
      setStoriesLoading(true);
    }
    setStoriesError(null);
    try {
      const data = await fetchStoriesFeed();
      if (reqId !== storiesReqIdRef.current) return;
      setStoryGroups(data.groups || []);
      setMyActiveStoriesCount(data.myActiveCount ?? 0);
      setMyUnreadRepliesCount(data.myUnreadRepliesCount ?? 0);
      setStoryDailyLimit(data.dailyLimit ?? 5);
    } catch (err) {
      if (reqId !== storiesReqIdRef.current) return;
      logDevError("Load stories feed", err);
      if (err?.name !== "ApiUnreachableError") {
        if (!silent) {
          setStoriesError(getFriendlyErrorMeta(err));
        }
      } else if (!silent) {
        setStoriesError({
          title: "Couldn't load stories",
          message: "Stories need a steady internet connection.",
          isNotFound: false,
        });
      }
    } finally {
      if (reqId === storiesReqIdRef.current) {
        setStoriesLoading(false);
      }
    }
  }, [userId]);

  const loadFeed = useCallback(
    async ({
      page = 1,
      append = false,
      search = debouncedSearch,
      activeFilters = filters,
      activeSort = sort,
    } = {}) => {
      const reqId = ++feedReqIdRef.current;
      const isDefaultFeed =
        !search &&
        !activeFilters.type &&
        !activeFilters.course &&
        !activeFilters.year &&
        !activeFilters.subject &&
        activeSort === "newest";

      if (append) {
        setLoadingMore(true);
      } else {
        setPostsLoading(true);
        setPostsError(null);
      }

      if (!navigator.onLine) {
        try {
          const cached = await getCachedFeedPages();
          if (reqId !== feedReqIdRef.current) return;
          const filtered = filterOfflinePostsLocally(cached?.posts || [], {
            search,
            activeFilters,
            activeSort,
          });
          setPosts(filtered);
          setFeedPage(1);
          setFeedTotal(filtered.length);
          setFeedHasMore(false);
          if (cached?.filterOptions) {
            setFilterOptions(cached.filterOptions);
          }
        } finally {
          if (reqId === feedReqIdRef.current) {
            setPostsLoading(false);
            setLoadingMore(false);
          }
        }
        return;
      }

      try {
        const data = await fetchPosts({
          search,
          course: activeFilters.course,
          year: activeFilters.year,
          subject: activeFilters.subject,
          type: activeFilters.type,
          sort: activeSort,
          page,
        });
        if (reqId !== feedReqIdRef.current) return;

        const fetchedPosts = data.posts || [];
        if (append) {
          setPosts((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            const uniqueNew = fetchedPosts.filter((item) => !seen.has(item.id));
            return [...prev, ...uniqueNew];
          });
        } else {
          setPosts(fetchedPosts);
        }

        setFeedPage(data.page || page);
        setFeedTotal(data.total ?? fetchedPosts.length);
        setFeedHasMore(Boolean(data.hasMore));
        if (data.filterOptions) {
          setFilterOptions(data.filterOptions);
        }

        if (isDefaultFeed && (page === 1 || page === 2)) {
          await saveFeedCachePage(page, data);
        }
      } catch (err) {
        if (reqId !== feedReqIdRef.current) return;
        logDevError("Load feed", err);
        if (err?.name === "ApiUnreachableError") {
          const cached = await getCachedFeedPages();
          if (cached?.posts?.length && !navigator.onLine) {
            setPosts(cached.posts);
            setFeedTotal(cached.posts.length);
            setFeedHasMore(false);
          } else {
            markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
          }
        } else if (append) {
          showToast(getFriendlyError(err), "error");
        } else {
          setPostsError(getFriendlyErrorMeta(err));
        }
      } finally {
        if (reqId === feedReqIdRef.current) {
          setPostsLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [debouncedSearch, filters, sort, markApiUnreachable, showToast]
  );

  const loadSavedPostsData = useCallback(async () => {
    const reqId = ++savedReqIdRef.current;
    setSavedLoading(true);
    setSavedError(null);
    try {
      const data = await fetchSavedPosts();
      if (reqId !== savedReqIdRef.current) return;
      setSavedPosts(data.posts || []);
    } catch (err) {
      if (reqId !== savedReqIdRef.current) return;
      logDevError("Load saved posts", err);
      if (err?.name === "ApiUnreachableError") {
        if (navigator.onLine) {
          markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
        } else {
          setSavedError({
            status: null,
            isNotFound: false,
            title: "You're offline",
            message: FRIENDLY_OFFLINE_BANNER,
          });
        }
      } else {
        setSavedError(getFriendlyErrorMeta(err));
      }
    } finally {
      if (reqId === savedReqIdRef.current) {
        setSavedLoading(false);
      }
    }
  }, [markApiUnreachable]);

  const loadProfileHeader = useCallback(async () => {
    const reqId = ++profileReqIdRef.current;
    if (!navigator.onLine) {
      setProfileLoading(false);
      setProfileError(null);
      return;
    }

    setProfileLoading(true);
    setProfileError(null);
    try {
      const meData = await fetchMyProfile();
      if (reqId !== profileReqIdRef.current) return;
      setUser(meData.user);
      setStoredUser(meData.user);
      setProfileStats(
        meData.stats || {
          totalPosts: 0,
          archivedPosts: 0,
          activePosts: 0,
        }
      );
    } catch (err) {
      if (reqId !== profileReqIdRef.current) return;
      logDevError("Load profile header", err);
      if (err?.name === "ApiUnreachableError") {
        if (navigator.onLine) {
          markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
        }
      } else {
        setProfileError(getFriendlyErrorMeta(err));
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
      if (!navigator.onLine) {
        setMyPostsLoading(false);
        return;
      }

      setMyPostsLoading(true);
      setMyPostsError(null);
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
        logDevError("Load profile posts", err);
        if (err?.name === "ApiUnreachableError") {
          if (navigator.onLine) {
            markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
          }
        } else {
          setMyPostsError(getFriendlyErrorMeta(err));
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
      setPublicError(null);
      try {
        const data = await fetchUserProfile(targetUserId);
        if (reqId !== publicReqIdRef.current) return;
        setPublicUser(data.user);
        setPublicPosts(data.posts || []);
      } catch (err) {
        if (reqId !== publicReqIdRef.current) return;
        logDevError("Load public profile", err);
        if (err?.name === "ApiUnreachableError") {
          if (navigator.onLine) {
            markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
          } else {
            setPublicError({
              status: null,
              isNotFound: false,
              title: "You're offline",
              message:
                "Connect to the internet to view this student's profile.",
            });
          }
        } else {
          setPublicError(getFriendlyErrorMeta(err));
        }
      } finally {
        if (reqId === publicReqIdRef.current) {
          setPublicLoading(false);
        }
      }
    },
    [markApiUnreachable]
  );

  const loadPostDetailData = useCallback(
    async (targetPostId) => {
      const reqId = ++detailReqIdRef.current;
      setDetailLoading(true);
      setDetailError(null);

      if (!navigator.onLine) {
        try {
          const [cachedDetail, offlineEntry] = await Promise.all([
            getCachedPostDetail(targetPostId),
            getOfflinePost(targetPostId),
          ]);
          if (reqId !== detailReqIdRef.current) return;
          if (cachedDetail?.post) {
            setDetailPost(cachedDetail.post);
          } else if (offlineEntry?.post) {
            setDetailPost(offlineEntry.post);
          } else {
            setDetailError({
              status: null,
              isNotFound: false,
              title: "You're offline",
              message:
                "This post isn't saved for offline reading yet.",
            });
          }
        } finally {
          if (reqId === detailReqIdRef.current) {
            setDetailLoading(false);
          }
        }
        return;
      }

      try {
        const postData = await fetchPostById(targetPostId);
        if (reqId !== detailReqIdRef.current) return;
        setDetailPost(postData.post);
        await savePostDetailCache(postData.post, []);
      } catch (err) {
        if (reqId !== detailReqIdRef.current) return;
        logDevError("Load post detail", err);
        if (err?.name === "ApiUnreachableError") {
          const cachedDetail = await getCachedPostDetail(targetPostId);
          if (cachedDetail?.post && !navigator.onLine) {
            setDetailPost(cachedDetail.post);
          } else {
            markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
          }
        } else {
          setDetailError(getFriendlyErrorMeta(err));
        }
      } finally {
        if (reqId === detailReqIdRef.current) {
          setDetailLoading(false);
        }
      }
    },
    [markApiUnreachable]
  );

  const uploadSingleOutboxItem = useCallback(async (item) => {
    const formData = new FormData();
    formData.append("title", item.title);
    formData.append("subject", item.subject);
    formData.append("course", item.course);
    formData.append("year", item.year);
    formData.append("type", item.type);
    if (item.tags) {
      formData.append("tags", item.tags);
    }
    const fileToUpload = new File([item.fileBlob], item.fileName, {
      type: item.mimeType || item.fileBlob?.type || "application/octet-stream",
    });
    formData.append("file", fileToUpload);
    return createPost(formData);
  }, []);

  const syncOutbox = useCallback(
    async (uid) => {
      if (!uid || !navigator.onLine || syncingOutboxRef.current) return;

      const items = await getOutboxItems(uid);
      const pending = items.filter((entry) => entry.status === "pending");
      if (pending.length === 0) return;

      syncingOutboxRef.current = true;
      setSyncingOutbox(true);
      let uploadedCount = 0;
      let failedCount = 0;

      try {
        for (const item of pending) {
          if (!navigator.onLine) break;

          await updateOutboxItem(item.id, { status: "uploading", errorMessage: "" });
          await refreshOutbox(uid);

          try {
            const data = await uploadSingleOutboxItem(item);
            await removeOutboxItem(item.id);
            uploadedCount += 1;
            if (data?.post) {
              setPosts((prev) => [data.post, ...prev]);
              setFeedTotal((prev) => prev + 1);
              setMyActivePosts((prev) => [data.post, ...prev]);
              setProfileStats((prev) => ({
                ...prev,
                totalPosts: prev.totalPosts + 1,
                activePosts: prev.activePosts + 1,
              }));
            }
          } catch (err) {
            failedCount += 1;
            logDevError("Sync outbox item", err);
            const isTransient =
              err?.name === "ApiUnreachableError" ||
              err?.status === 502 ||
              err?.status === 503 ||
              err?.status === 504;
            await updateOutboxItem(item.id, {
              status: isTransient ? "pending" : "failed",
              errorMessage: isTransient
                ? "Waiting to retry automatically when the server responds."
                : getFriendlyError(err),
            });
          }
        }

        await refreshOutbox(uid);

        if (uploadedCount > 0 && failedCount === 0) {
          showToast("Your pending notes were uploaded");
        } else if (failedCount > 0) {
          showToast(
            "Some pending uploads failed. Open Profile to retry.",
            "error"
          );
        }
      } finally {
        syncingOutboxRef.current = false;
        setSyncingOutbox(false);
      }
    },
    [refreshOutbox, showToast, uploadSingleOutboxItem]
  );

  const initializeApp = useCallback(async () => {
    const token = getStoredToken();

    if (!navigator.onLine) {
      setIsOnline(false);
      setApiStatus({
        checking: false,
        reachable: true,
        healthy: true,
        message: "Offline mode",
      });
      if (token) {
        setUser(getStoredUser());
      }
      setAuthChecking(false);
      return;
    }

    setApiStatus({
      checking: false,
      reachable: true,
      healthy: true,
      message: "",
    });

    if (!hasWarmedRef.current) {
      hasWarmedRef.current = true;
      warmBackend();
    }

    if (token) {
      setAuthChecking(true);
      try {
        const me = await fetchCurrentUser();
        setUser(me.user);
        setStoredUser(me.user);
      } catch (err) {
        logDevError("Fetch current user", err);
        const isUnavailable =
          err?.name === "ApiUnreachableError" ||
          err?.status === 502 ||
          err?.status === 503 ||
          err?.status === 504;
        if (isUnavailable) {
          setUser(getStoredUser());
          markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
          setAuthChecking(false);
          return;
        }
        if (err?.status === 403 && /suspended/i.test(err?.message || "")) {
          showToast(getFriendlyError(err), "error");
        }
        setStoredToken("");
        setStoredUser(null);
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    } else {
      setStoredUser(null);
      setUser(null);
      setAuthChecking(false);
    }
  }, [markApiUnreachable, showToast]);

  useEffect(() => {
    initializeApp();
  }, [initializeApp]);

  // Listen to browser online / offline events
  useEffect(() => {
    function handleOffline() {
      setIsOnline(false);
    }

    async function handleOnline() {
      setIsOnline(true);
      await initializeApp();
      if (userId) {
        await syncOutbox(userId);
      }
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [initializeApp, syncOutbox, userId]);

  // Auto-sync pending outbox items when app loads online with logged-in user
  useEffect(() => {
    if (isOnline && apiStatus.healthy && !authChecking && userId) {
      syncOutbox(userId);
    }
  }, [isOnline, apiStatus.healthy, authChecking, userId, syncOutbox]);

  // Load fresh stories when viewing feed online while authenticated (never cached).
  useEffect(() => {
    if (apiStatus.checking || authChecking) return undefined;
    if (routeName !== "feed") return undefined;
    if (!isOnline || !apiStatus.healthy || !userId) {
      setStoriesLoading(false);
      setStoriesError(null);
      return undefined;
    }

    loadStories();
    return () => {
      storiesReqIdRef.current += 1;
    };
  }, [routeName, userId, isOnline, apiStatus.checking, apiStatus.healthy, authChecking, loadStories]);

  // Fetch page 1 of feed whenever route is feed (or search/filter/sort/userId/online changes)
  useEffect(() => {
    if (apiStatus.checking || authChecking) return undefined;
    if (isOnline && !apiStatus.healthy) return undefined;
    if (routeName !== "feed") return undefined;

    loadFeed({
      page: 1,
      append: false,
      search: debouncedSearch,
      activeFilters: filters,
      activeSort: sort,
    });
    return () => {
      feedReqIdRef.current += 1;
    };
  }, [
    routeName,
    userId,
    isOnline,
    debouncedSearch,
    filters,
    sort,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadFeed,
  ]);

  // Saved posts route
  useEffect(() => {
    if (apiStatus.checking || authChecking) return undefined;
    if (isOnline && !apiStatus.healthy) return undefined;
    if (routeName !== "saved" || !userId) return undefined;
    if (!isOnline) {
      setSavedError({
        status: null,
        isNotFound: false,
        title: "You're offline",
        message: FRIENDLY_OFFLINE_BANNER,
      });
      setSavedLoading(false);
      return undefined;
    }

    loadSavedPostsData();
    return () => {
      savedReqIdRef.current += 1;
    };
  }, [
    routeName,
    userId,
    isOnline,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadSavedPostsData,
  ]);

  // Profile header ONLY (never refetched on tab switch or user object mutation)
  useEffect(() => {
    if (apiStatus.checking || authChecking) return undefined;
    if (isOnline && !apiStatus.healthy) return undefined;
    if (routeName !== "profile" || !userId) return undefined;

    loadProfileHeader();
    return () => {
      profileReqIdRef.current += 1;
    };
  }, [
    routeName,
    userId,
    isOnline,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadProfileHeader,
  ]);

  // Profile tab posts
  useEffect(() => {
    if (apiStatus.checking || authChecking) return undefined;
    if (isOnline && !apiStatus.healthy) return undefined;
    if (routeName !== "profile" || !userId) return undefined;

    loadProfilePosts(profileTab);
    return () => {
      myPostsReqIdRef.current += 1;
    };
  }, [
    routeName,
    userId,
    isOnline,
    profileTab,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadProfilePosts,
  ]);

  // Public profile route (/user/:id)
  useEffect(() => {
    if (apiStatus.checking || authChecking) return undefined;
    if (isOnline && !apiStatus.healthy) return undefined;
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
    isOnline,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadPublicProfileData,
  ]);

  // Post detail & comments route (/post/:id)
  useEffect(() => {
    if (apiStatus.checking || authChecking) return undefined;
    if (isOnline && !apiStatus.healthy) return undefined;
    if (routeName !== "post-detail" || !detailPostId) return undefined;

    loadPostDetailData(detailPostId);
    return () => {
      detailReqIdRef.current += 1;
    };
  }, [
    routeName,
    detailPostId,
    userId,
    isOnline,
    apiStatus.checking,
    apiStatus.healthy,
    authChecking,
    loadPostDetailData,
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

  function handleOpenSaved() {
    if (!user) {
      openAuth(
        "login",
        "Please log in or sign up to view your saved posts.",
        "/saved"
      );
      return;
    }
    navigate("/saved");
  }

  function handleOpenOfflineLibrary(postId = "") {
    setSelectedOfflinePostId(postId);
    navigate("/offline");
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
    if (!targetId || !isOnline) return;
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

  function handleOpenPostDetail(postId) {
    if (!postId) return;
    navigate(`/post/${postId}`);
  }

  async function handleInstallFromProfile() {
    const result = await pwaInstall.triggerInstall();
    if (result === "accepted") {
      showToast("Installing CampusNotes...");
    } else if (result === "unavailable") {
      showToast(
        "Open your browser menu and choose Add to Home screen to install."
      );
    }
  }

  function handleAuthSuccess(token, authenticatedUser, mode) {
    setStoredToken(token);
    setStoredUser(authenticatedUser);
    setUser(authenticatedUser);
    setAuthPrompt("");
    const currentPath =
      route.name === "profile" ||
      route.name === "admin" ||
      route.name === "saved" ||
      route.name === "upload" ||
      route.name === "public-profile" ||
      route.name === "post-detail"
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
    setStoredUser(null);
    setUser(null);
    setProfileTab("active");
    setSavedPosts([]);
    setStoryGroups([]);
    setMyActiveStoriesCount(0);
    setMyUnreadRepliesCount(0);
    setStoriesError(null);
    setCreateStoryOpen(false);
    setStoryViewerState({ open: false, groupIndex: 0, storyIndex: 0 });
    setDeletingStory(null);
    setDeletingStoryReply(null);
    setOutboxItems([]);
    setMyActivePosts([]);
    setMyArchivedPosts([]);
    setProfileStats({ totalPosts: 0, archivedPosts: 0, activePosts: 0 });
    setProfileError(null);
    setMyPostsError(null);
    setSavedError(null);
    navigate("/", { replace: true });
    showToast("You have been logged out.");
  }

  function handleUploaded(newPost) {
    setPosts((prev) => [newPost, ...prev]);
    setFeedTotal((prev) => prev + 1);
    setMyActivePosts((prev) => [newPost, ...prev]);
    setProfileStats((prev) => ({
      ...prev,
      totalPosts: prev.totalPosts + 1,
      activePosts: prev.activePosts + 1,
    }));
    navigate("/");
    showToast("Your material is now live on the feed!");
  }

  async function handleQueueOfflineUpload(payload, { serverWaking = false } = {}) {
    if (!user?.id) {
      throw new Error("Please log in to queue uploads.");
    }
    await addOutboxItem({
      userId: user.id,
      title: payload.title,
      subject: payload.subject,
      course: payload.course,
      year: payload.year,
      type: payload.type,
      tags: payload.tags,
      fileBlob: payload.file,
      fileName: payload.file.name,
      mimeType: payload.file.type,
      fileSize: payload.file.size,
    });
    await refreshOutbox(user.id);
    navigate("/profile");
    showToast(
      serverWaking
        ? "Server is taking a moment to respond. Saved to upload outbox to retry later."
        : "Saved to upload outbox. Will upload when online."
    );
  }

  async function handleRetryOutboxItem(item) {
    if (!isOnline) return;
    await updateOutboxItem(item.id, { status: "uploading", errorMessage: "" });
    await refreshOutbox(userId);
    try {
      const data = await uploadSingleOutboxItem(item);
      await removeOutboxItem(item.id);
      await refreshOutbox(userId);
      if (data?.post) {
        setPosts((prev) => [data.post, ...prev]);
        setFeedTotal((prev) => prev + 1);
        setMyActivePosts((prev) => [data.post, ...prev]);
        setProfileStats((prev) => ({
          ...prev,
          totalPosts: prev.totalPosts + 1,
          activePosts: prev.activePosts + 1,
        }));
      }
      showToast("Your pending notes were uploaded");
    } catch (err) {
      logDevError("Retry outbox item", err);
      const isTransient =
        err?.name === "ApiUnreachableError" ||
        err?.status === 502 ||
        err?.status === 503 ||
        err?.status === 504;
      const friendlyMsg = getFriendlyError(err);
      await updateOutboxItem(item.id, {
        status: isTransient ? "pending" : "failed",
        errorMessage: isTransient
          ? "Waiting to retry automatically when the server responds."
          : friendlyMsg,
      });
      await refreshOutbox(userId);
      showToast(friendlyMsg, "error");
    }
  }

  async function handleRemoveOutboxItem(itemId) {
    await removeOutboxItem(itemId);
    await refreshOutbox(userId);
    showToast("Removed from upload outbox.");
  }

  async function handleSaveOffline(post) {
    if (!isOnline) {
      showToast("Connect to the internet to download for offline reading.", "error");
      return;
    }
    setOfflineProgressMap((prev) => ({ ...prev, [post.id]: 0 }));
    try {
      const blob = await downloadPostBlobWithProgress(post, (pct) => {
        setOfflineProgressMap((prev) => ({ ...prev, [post.id]: pct }));
      });
      await saveOfflinePost(post, blob);
      await refreshOfflineLibrary();
      showToast("Saved for offline reading!");
    } catch (err) {
      logDevError("Save offline", err);
      showToast(getFriendlyError(err), "error");
    } finally {
      setOfflineProgressMap((prev) => {
        const next = { ...prev };
        delete next[post.id];
        return next;
      });
    }
  }

  async function handleRemoveOffline(postId) {
    await removeOfflinePost(postId);
    if (selectedOfflinePostId === postId) {
      setSelectedOfflinePostId("");
    }
    await refreshOfflineLibrary();
    showToast("Removed from offline storage.");
  }

  async function handleClearAllOffline() {
    await clearOfflinePosts();
    setSelectedOfflinePostId("");
    await refreshOfflineLibrary();
    showToast("Cleared all offline files.");
  }

  const loadSheetComments = useCallback(async (post) => {
    if (!post?.id) return;
    const reqId = ++commentSheetReqIdRef.current;
    setSheetCommentsLoading(true);
    setSheetCommentsError(null);

    if (!navigator.onLine) {
      try {
        const cachedDetail = await getCachedPostDetail(post.id);
        if (reqId !== commentSheetReqIdRef.current) return;
        setSheetComments(cachedDetail?.comments || []);
      } finally {
        if (reqId === commentSheetReqIdRef.current) {
          setSheetCommentsLoading(false);
        }
      }
      return;
    }

    try {
      const data = await fetchPostComments(post.id);
      if (reqId !== commentSheetReqIdRef.current) return;
      const loadedComments = data.comments || [];
      setSheetComments(loadedComments);
      await savePostDetailCache(post, loadedComments);
    } catch (err) {
      if (reqId !== commentSheetReqIdRef.current) return;
      logDevError("Load sheet comments", err);
      setSheetCommentsError(getFriendlyErrorMeta(err));
    } finally {
      if (reqId === commentSheetReqIdRef.current) {
        setSheetCommentsLoading(false);
      }
    }
  }, []);

  function handleOpenComments(post) {
    if (!post?.id || post.isArchived) return;
    setSheetComments([]);
    setCommentSheetPost(post);
    loadSheetComments(post);
  }

  function handleCloseComments() {
    commentSheetReqIdRef.current += 1;
    setCommentSheetPost(null);
  }

  function updatePostAcrossLists(postId, updater) {
    setPosts((prev) => updatePostInList(prev, postId, updater));
    setSavedPosts((prev) => updatePostInList(prev, postId, updater));
    setMyActivePosts((prev) => updatePostInList(prev, postId, updater));
    setMyArchivedPosts((prev) => updatePostInList(prev, postId, updater));
    setPublicPosts((prev) => updatePostInList(prev, postId, updater));
    setDetailPost((prev) => (prev && prev.id === postId ? updater(prev) : prev));
    setCommentSheetPost((prev) =>
      prev && prev.id === postId ? updater(prev) : prev
    );
  }

  async function handleToggleLike(post) {
    if (!isOnline) return;
    if (!user) {
      openAuth(
        "login",
        "Please log in to like notes and question papers.",
        window.location.pathname
      );
      return;
    }

    const snapshot = {
      feed: posts,
      saved: savedPosts,
      active: myActivePosts,
      archived: myArchivedPosts,
      pub: publicPosts,
      detail: detailPost,
    };

    const nextLiked = !post.isLiked;
    const nextLikesCount = Math.max(
      0,
      (post.likesCount ?? 0) + (nextLiked ? 1 : -1)
    );

    updatePostAcrossLists(post.id, (p) => ({
      ...p,
      isLiked: nextLiked,
      likesCount: nextLikesCount,
    }));

    try {
      const data = await toggleLikePost(post.id);
      updatePostAcrossLists(post.id, (p) => ({
        ...p,
        isLiked: data.liked,
        likesCount: data.likesCount,
      }));
    } catch (err) {
      setPosts(snapshot.feed);
      setSavedPosts(snapshot.saved);
      setMyActivePosts(snapshot.active);
      setMyArchivedPosts(snapshot.archived);
      setPublicPosts(snapshot.pub);
      setDetailPost(snapshot.detail);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
      } else {
        logDevError("Toggle like", err);
        showToast(getFriendlyError(err), "error");
      }
    }
  }

  async function handleToggleSave(post) {
    if (!isOnline) return;
    if (!user) {
      openAuth(
        "login",
        "Please log in to bookmark posts for later.",
        window.location.pathname
      );
      return;
    }

    const snapshot = {
      feed: posts,
      saved: savedPosts,
      active: myActivePosts,
      archived: myArchivedPosts,
      pub: publicPosts,
      detail: detailPost,
    };

    const nextSaved = !post.isSaved;
    const nextSavesCount = Math.max(
      0,
      (post.savesCount ?? 0) + (nextSaved ? 1 : -1)
    );
    const updatedPost = {
      ...post,
      isSaved: nextSaved,
      savesCount: nextSavesCount,
    };

    updatePostAcrossLists(post.id, () => updatedPost);
    if (nextSaved) {
      setSavedPosts((prev) =>
        prev.some((item) => item.id === post.id)
          ? prev
          : sortNewestFirst([updatedPost, ...prev])
      );
    } else {
      setSavedPosts((prev) => removePostFromList(prev, post.id));
    }

    try {
      const data = await toggleSavePost(post.id);
      updatePostAcrossLists(post.id, (p) => ({
        ...p,
        isSaved: data.saved,
        savesCount: data.savesCount,
      }));
      showToast(data.saved ? "Saved to bookmarks!" : "Removed from saved.");
    } catch (err) {
      setPosts(snapshot.feed);
      setSavedPosts(snapshot.saved);
      setMyActivePosts(snapshot.active);
      setMyArchivedPosts(snapshot.archived);
      setPublicPosts(snapshot.pub);
      setDetailPost(snapshot.detail);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
      } else {
        logDevError("Toggle save", err);
        showToast(getFriendlyError(err), "error");
      }
    }
  }

  async function handleAddComment(postId, text) {
    try {
      const data = await addPostComment(postId, text);
      setSheetComments((prev) => [data.comment, ...prev]);
      updatePostAcrossLists(postId, (p) => ({
        ...p,
        commentsCount: data.commentsCount,
      }));
      showToast("Comment posted!");
    } catch (err) {
      logDevError("Add comment", err);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
      }
      throw err;
    }
  }

  async function handleDeleteComment(comment) {
    const snapshotComments = sheetComments;
    const snapshotSheetPost = commentSheetPost;
    const snapshotDetail = detailPost;
    const snapshotFeed = posts;
    const snapshotSaved = savedPosts;

    setSheetComments((prev) => prev.filter((item) => item.id !== comment.id));
    updatePostAcrossLists(comment.postId, (p) => ({
      ...p,
      commentsCount: Math.max(0, (p.commentsCount ?? 0) - 1),
    }));

    try {
      const data = await deleteComment(comment.id);
      updatePostAcrossLists(comment.postId, (p) => ({
        ...p,
        commentsCount: data.commentsCount,
      }));
      showToast("Comment deleted.");
    } catch (err) {
      setSheetComments(snapshotComments);
      setCommentSheetPost(snapshotSheetPost);
      setDetailPost(snapshotDetail);
      setPosts(snapshotFeed);
      setSavedPosts(snapshotSaved);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
      } else {
        logDevError("Delete comment", err);
        showToast(getFriendlyError(err), "error");
      }
    }
  }

  async function handleUpdateProfile(formData) {
    const data = await updateMyProfile(formData);
    const updatedUser = data.user;
    setUser(updatedUser);
    setStoredUser(updatedUser);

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
    setSavedPosts(syncUploader);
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
      saved: savedPosts,
      active: myActivePosts,
      archived: myArchivedPosts,
      pub: publicPosts,
      detail: detailPost,
    };

    const optimisticPost = {
      ...post,
      title: payload.title,
      subject: payload.subject,
      type: payload.type,
      tags: payload.tags.length > 0 ? payload.tags : post.tags,
    };

    updatePostAcrossLists(post.id, () => optimisticPost);
    setEditingPost(null);

    try {
      const data = await updatePost(post.id, payload);
      updatePostAcrossLists(post.id, () => data.post);
      showToast("Post updated!");
    } catch (err) {
      setPosts(snapshot.feed);
      setSavedPosts(snapshot.saved);
      setMyActivePosts(snapshot.active);
      setMyArchivedPosts(snapshot.archived);
      setPublicPosts(snapshot.pub);
      setDetailPost(snapshot.detail);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
      } else {
        logDevError("Edit post", err);
        showToast(getFriendlyError(err), "error");
      }
    }
  }

  async function handleToggleArchive(post) {
    const snapshot = {
      feed: posts,
      saved: savedPosts,
      active: myActivePosts,
      archived: myArchivedPosts,
      pub: publicPosts,
      detail: detailPost,
      stats: profileStats,
    };

    const archiving = !post.isArchived;
    const optimisticPost = { ...post, isArchived: archiving };

    if (archiving) {
      setPosts((prev) => removePostFromList(prev, post.id));
      setSavedPosts((prev) => removePostFromList(prev, post.id));
      setMyActivePosts((prev) => removePostFromList(prev, post.id));
      setPublicPosts((prev) => removePostFromList(prev, post.id));
      setMyArchivedPosts((prev) => sortNewestFirst([optimisticPost, ...prev]));
      setFeedTotal((prev) => Math.max(0, prev - 1));
      setProfileStats((prev) => ({
        ...prev,
        archivedPosts: prev.archivedPosts + 1,
        activePosts: Math.max(0, prev.activePosts - 1),
      }));
      removePostFromCaches(post.id);
    } else {
      setMyArchivedPosts((prev) => removePostFromList(prev, post.id));
      setMyActivePosts((prev) => sortNewestFirst([optimisticPost, ...prev]));
      setPosts((prev) => sortNewestFirst([optimisticPost, ...prev]));
      setFeedTotal((prev) => prev + 1);
      setProfileStats((prev) => ({
        ...prev,
        archivedPosts: Math.max(0, prev.archivedPosts - 1),
        activePosts: prev.activePosts + 1,
      }));
    }

    if (detailPost?.id === post.id) {
      setDetailPost(optimisticPost);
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
      if (detailPost?.id === post.id) {
        setDetailPost(saved);
      }
      showToast(
        saved.isArchived ? "Post moved to archive." : "Post restored to feed!"
      );
    } catch (err) {
      setPosts(snapshot.feed);
      setSavedPosts(snapshot.saved);
      setMyActivePosts(snapshot.active);
      setMyArchivedPosts(snapshot.archived);
      setPublicPosts(snapshot.pub);
      setDetailPost(snapshot.detail);
      setProfileStats(snapshot.stats);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
      } else {
        logDevError("Toggle archive", err);
        showToast(getFriendlyError(err), "error");
      }
    }
  }

  function handleOpenReportPost(post) {
    if (!isOnline) return;
    if (!user) {
      openAuth(
        "login",
        "Please log in to report content.",
        window.location.pathname
      );
      return;
    }
    setReportTarget({
      type: "post",
      id: post.id,
      label: post.title,
    });
  }

  function handleOpenReportComment(comment) {
    if (!isOnline) return;
    if (!user) {
      openAuth(
        "login",
        "Please log in to report comments.",
        window.location.pathname
      );
      return;
    }
    setReportTarget({
      type: "comment",
      id: comment.id,
      label: comment.text?.slice(0, 80) || "Comment",
    });
  }

  const handleStoryViewersSheetChange = useCallback((isOpen, closeFn) => {
    storyOverlayOpenRef.current = Boolean(isOpen);
    storyOverlayCloseRef.current = closeFn || null;
  }, []);

  const handleStoryDisplayed = useCallback(
    async (story) => {
      if (!story?.id || story.isOwn || story.seen || !navigator.onLine) return;

      // Update local state immediately so ring flips from unseen -> seen cleanly.
      setStoryGroups((prev) =>
        prev.map((group) => {
          if (group.isOwn) return group;
          if (!group.stories.some((item) => item.id === story.id)) return group;
          const updatedStories = group.stories.map((item) =>
            item.id === story.id ? { ...item, seen: true } : item
          );
          const unseenCount = updatedStories.filter((item) => !item.seen).length;
          return {
            ...group,
            stories: updatedStories,
            unseenCount,
            hasUnseen: unseenCount > 0,
          };
        })
      );

      try {
        await markStoryViewed(story.id);
      } catch (err) {
        logDevError("Mark story viewed", err);
      }
    },
    []
  );

  function handleOpenCreateStory() {
    if (!isOnline) {
      showToast("Stories need internet to upload.", "error");
      return;
    }
    if (!user) {
      openAuth("login", "Log in to share a campus story.", "/");
      return;
    }
    if (myActiveStoriesCount >= storyDailyLimit) {
      showToast(
        `You can share up to ${storyDailyLimit} active stories per day.`,
        "error"
      );
      return;
    }
    setCreateStoryOpen(true);
  }

  async function handleStoryCreated(createdStory) {
    setCreateStoryOpen(false);
    setStoriesError(null);

    if (createdStory?.id && user?.id) {
      const normalizedStory = {
        ...createdStory,
        isOwn: true,
        seen: true,
        liked: false,
        likeCount: createdStory.likeCount ?? 0,
        repliesCount: createdStory.repliesCount ?? 0,
        unreadRepliesCount: createdStory.unreadRepliesCount ?? 0,
        user: createdStory.user || {
          id: user.id,
          name: user.name,
          course: user.course || "",
          year: user.year || "",
          avatar: user.avatar || "",
        },
      };

      setStoryGroups((prev) => {
        const ownIdx = prev.findIndex(
          (g) => g.isOwn || String(g.user?.id) === String(user.id)
        );
        if (ownIdx >= 0) {
          const existing = prev[ownIdx];
          const alreadyExists = existing.stories.some(
            (s) => String(s.id) === String(normalizedStory.id)
          );
          const updatedGroup = {
            ...existing,
            isOwn: true,
            latestStoryAt: normalizedStory.createdAt || existing.latestStoryAt,
            stories: alreadyExists
              ? existing.stories
              : [...existing.stories, normalizedStory],
          };
          const others = prev.filter((_, idx) => idx !== ownIdx);
          return [updatedGroup, ...others];
        }
        return [
          {
            user: normalizedStory.user,
            isOwn: true,
            hasUnseen: false,
            unseenCount: 0,
            latestStoryAt: normalizedStory.createdAt || new Date().toISOString(),
            stories: [normalizedStory],
          },
          ...prev,
        ];
      });
      setMyActiveStoriesCount((prev) => prev + 1);
      showToast("Your story is live for 24 hours!");
      await loadStories({ silent: true });
      return;
    }

    showToast("Story posted, refreshing your stories...");
    await loadStories({ silent: false });
  }

  const handleToggleLikeStory = useCallback(
    async (story, { onlyLike = false } = {}) => {
      if (!story?.id || !navigator.onLine || story.isOwn) return;
      if (onlyLike && story.liked) return;

      const seq = (storyLikeSeqRef.current.get(story.id) || 0) + 1;
      storyLikeSeqRef.current.set(story.id, seq);

      const prevLiked = Boolean(story.liked);
      const prevCount = story.likeCount ?? 0;
      const nextLiked = onlyLike ? true : !prevLiked;
      const nextCount = Math.max(
        0,
        prevCount + (nextLiked === prevLiked ? 0 : nextLiked ? 1 : -1)
      );

      setStoryGroups((prev) =>
        prev.map((group) => ({
          ...group,
          stories: group.stories.map((item) =>
            item.id === story.id
              ? { ...item, liked: nextLiked, likeCount: nextCount }
              : item
          ),
        }))
      );

      try {
        const data = await toggleLikeStory(story.id);
        if (storyLikeSeqRef.current.get(story.id) !== seq) return;
        setStoryGroups((prev) =>
          prev.map((group) => ({
            ...group,
            stories: group.stories.map((item) =>
              item.id === story.id
                ? { ...item, liked: data.liked, likeCount: data.likeCount }
                : item
            ),
          }))
        );
      } catch (err) {
        if (storyLikeSeqRef.current.get(story.id) !== seq) return;
        logDevError("Toggle story like", err);
        setStoryGroups((prev) =>
          prev.map((group) => ({
            ...group,
            stories: group.stories.map((item) =>
              item.id === story.id
                ? { ...item, liked: prevLiked, likeCount: prevCount }
                : item
            ),
          }))
        );
        showToast(getFriendlyError(err), "error");
      }
    },
    [showToast]
  );

  const handleSendStoryReply = useCallback(
    async (story, text) => {
      const data = await replyToStory(story.id, text);
      showToast("Reply sent");
      return data;
    },
    [showToast]
  );

  const handleStoryRepliesRead = useCallback((storyId, totalCount) => {
    setStoryGroups((prev) => {
      const updated = prev.map((group) => ({
        ...group,
        stories: group.stories.map((item) =>
          item.id === storyId
            ? {
                ...item,
                unreadRepliesCount: 0,
                repliesCount:
                  typeof totalCount === "number" ? totalCount : item.repliesCount,
              }
            : item
        ),
      }));
      const remainingUnread = updated
        .filter((g) => g.isOwn)
        .flatMap((g) => g.stories)
        .reduce((sum, s) => sum + (s.unreadRepliesCount ?? 0), 0);
      setMyUnreadRepliesCount(remainingUnread);
      return updated;
    });
  }, []);

  const handleStoryCountsSync = useCallback((storyId, patch = {}) => {
    setStoryGroups((prev) =>
      prev.map((group) => ({
        ...group,
        stories: group.stories.map((item) =>
          item.id === storyId ? { ...item, ...patch } : item
        ),
      }))
    );
  }, []);

  function handleOpenReportStoryReply(reply) {
    if (!isOnline || !reply?.id) return;
    setReportTarget({
      type: "story_reply",
      id: reply.id,
      label: reply.text?.slice(0, 80) || "Story reply",
    });
  }

  async function handleConfirmDeleteStoryReply() {
    if (!deletingStoryReply) return;
    const targetReply = deletingStoryReply;
    setDeleteStoryReplyLoading(true);
    try {
      const res = await deleteStoryReply(targetReply.id);
      setDeletingStoryReply(null);
      setLastDeletedReplyId(targetReply.id);
      setStoryGroups((prev) => {
        const updated = prev.map((group) => ({
          ...group,
          stories: group.stories.map((item) =>
            item.id === targetReply.storyId
              ? {
                  ...item,
                  repliesCount: Math.max(0, (item.repliesCount ?? 1) - 1),
                  unreadRepliesCount: res?.wasUnread
                    ? Math.max(0, (item.unreadRepliesCount ?? 0) - 1)
                    : item.unreadRepliesCount,
                }
              : item
          ),
        }));
        const remainingUnread = updated
          .filter((g) => g.isOwn)
          .flatMap((g) => g.stories)
          .reduce((sum, s) => sum + (s.unreadRepliesCount ?? 0), 0);
        setMyUnreadRepliesCount(remainingUnread);
        return updated;
      });
      showToast("Reply deleted.");
    } catch (err) {
      logDevError("Delete story reply", err);
      showToast(getFriendlyError(err), "error");
    } finally {
      setDeleteStoryReplyLoading(false);
    }
  }

  function handleOpenReportStory(story) {
    if (!isOnline || !story?.id) return;
    if (!user) {
      setStoryViewerState({ open: false, groupIndex: 0, storyIndex: 0 });
      openAuth("login", "Please log in to report content.", "/");
      return;
    }
    setReportTarget({
      type: "story",
      id: story.id,
      label: story.caption || story.text?.slice(0, 80) || `${story.user?.name}'s story`,
    });
  }

  async function handleConfirmDeleteStory() {
    if (!deletingStory) return;
    const targetStory = deletingStory;
    setDeleteStoryLoading(true);
    try {
      await deleteStory(targetStory.id);
      setDeletingStory(null);
      setStoryGroups((prev) => {
        const currentGroupUserId =
          prev[storyViewerState.groupIndex]?.user?.id || null;
        const next = prev
          .map((group) => ({
            ...group,
            stories: group.stories.filter((s) => s.id !== targetStory.id),
          }))
          .filter((group) => group.stories.length > 0);
        const stillHasGroup =
          currentGroupUserId &&
          next.some((g) => String(g.user?.id) === String(currentGroupUserId));
        if (!stillHasGroup) {
          setStoryViewerState({ open: false, groupIndex: 0, storyIndex: 0 });
        } else {
          const nextGroupIdx = next.findIndex(
            (g) => String(g.user?.id) === String(currentGroupUserId)
          );
          const safeStory = Math.min(
            storyViewerState.storyIndex,
            Math.max(0, (next[nextGroupIdx]?.stories?.length || 1) - 1)
          );
          setStoryViewerState({
            open: true,
            groupIndex: nextGroupIdx,
            storyIndex: safeStory,
          });
        }
        return next;
      });
      setMyActiveStoriesCount((prev) => Math.max(0, prev - 1));
      showToast("Story deleted.");
    } catch (err) {
      logDevError("Delete story", err);
      showToast(getFriendlyError(err), "error");
    } finally {
      setDeleteStoryLoading(false);
    }
  }

  async function handleSubmitReport(target, payload) {
    if (target.type === "comment") {
      await reportComment(target.id, payload);
      setReportTarget(null);
      showToast("Comment reported. Thank you.");
      return;
    }

    if (target.type === "story_reply") {
      await reportStoryReply(target.id, payload);
      setReportTarget(null);
      showToast("Reply reported. Thank you.");
      return;
    }

    if (target.type === "story") {
      const res = await reportStory(target.id, payload);
      setReportTarget(null);
      if (res.autoHidden) {
        setStoryGroups((prev) =>
          prev
            .map((group) => ({
              ...group,
              stories: group.stories.filter((s) => s.id !== target.id),
            }))
            .filter((group) => group.stories.length > 0)
        );
        setStoryViewerState({ open: false, groupIndex: 0, storyIndex: 0 });
        showToast("Report submitted. Story was auto-hidden for review.");
      } else {
        showToast("Story reported. Thank you.");
      }
      return;
    }

    const res = await reportPost(target.id, payload);
    setReportTarget(null);
    if (res.autoHidden) {
      setPosts((prev) => removePostFromList(prev, target.id));
      setSavedPosts((prev) => removePostFromList(prev, target.id));
      setPublicPosts((prev) => removePostFromList(prev, target.id));
      setFeedTotal((prev) => Math.max(0, prev - 1));
      await removePostFromCaches(target.id);
      if (routeName === "post-detail" && detailPostId === target.id) {
        navigate("/");
      }
      showToast("Report submitted. Post was auto-hidden for review.");
    } else {
      showToast("Report submitted. Thank you.");
    }
  }

  async function handleConfirmDelete() {
    if (!deletingPost) return;
    const post = deletingPost;
    const snapshot = {
      feed: posts,
      saved: savedPosts,
      active: myActivePosts,
      archived: myArchivedPosts,
      pub: publicPosts,
      detail: detailPost,
      stats: profileStats,
    };

    setDeleteLoading(true);
    setDeletingPost(null);

    setPosts((prev) => removePostFromList(prev, post.id));
    setSavedPosts((prev) => removePostFromList(prev, post.id));
    setMyActivePosts((prev) => removePostFromList(prev, post.id));
    setMyArchivedPosts((prev) => removePostFromList(prev, post.id));
    setPublicPosts((prev) => removePostFromList(prev, post.id));
    if (!post.isArchived) {
      setFeedTotal((prev) => Math.max(0, prev - 1));
    }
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
      await removePostFromCaches(post.id);
      if (routeName === "post-detail" && detailPostId === post.id) {
        setDetailPost(null);
        navigate("/");
      }
      showToast("Post deleted permanently.");
    } catch (err) {
      setPosts(snapshot.feed);
      setSavedPosts(snapshot.saved);
      setMyActivePosts(snapshot.active);
      setMyArchivedPosts(snapshot.archived);
      setPublicPosts(snapshot.pub);
      setDetailPost(snapshot.detail);
      setProfileStats(snapshot.stats);
      if (err?.name === "ApiUnreachableError") {
        markApiUnreachable(FRIENDLY_GENERIC_MESSAGE);
      } else {
        logDevError("Delete post", err);
        showToast(getFriendlyError(err), "error");
      }
    } finally {
      setDeleteLoading(false);
    }
  }

  function handleFilterChange(key, value) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  function handleClearAllFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setFilters({ type: "", course: "", year: "", subject: "" });
    setSort("newest");
  }

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      searchInput.trim() ||
      filters.type ||
      filters.course ||
      filters.year ||
      filters.subject ||
      sort !== "newest"
  );

  const isApiDownWhileOnline =
    isOnline &&
    !apiStatus.checking &&
    (!apiStatus.reachable || !apiStatus.healthy) &&
    routeName !== "offline";

  const showAuthScreen =
    route.name === "auth" ||
    ((route.name === "upload" ||
      route.name === "saved" ||
      route.name === "profile" ||
      route.name === "admin" ||
      route.name === "public-profile") &&
      !user);

  const authMode = route.name === "auth" ? route.mode : "login";

  const activeOfflineRecord = useMemo(
    () => offlineItems.find((item) => item.id === detailPostId) || null,
    [offlineItems, detailPostId]
  );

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
                  disabled={!isOnline}
                  title={!isOnline ? "Unavailable while offline" : undefined}
                  onClick={() => openAuth("login")}
                >
                  Log in
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!isOnline}
                  title={!isOnline ? "Unavailable while offline" : undefined}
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
        <PwaPrompts
          showInstallBanner={pwaInstall.showInstallBanner}
          onInstallClick={async () => {
            const outcome = await pwaInstall.triggerInstall();
            if (outcome === "dismissed") {
              pwaInstall.dismissInstallBanner();
            }
          }}
          onDismissInstall={pwaInstall.dismissInstallBanner}
        />

        {!isOnline ? (
          <div className="offline-banner" role="status">
            <span>{FRIENDLY_OFFLINE_BANNER}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleOpenOfflineLibrary("")}
            >
              Offline ({offlineStats.count})
            </button>
          </div>
        ) : null}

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

        {isServerWaking && isOnline && !isApiDownWhileOnline ? (
          <div className="waking-banner" role="status" aria-live="polite">
            <div className="spinner waking-spinner" aria-hidden="true" />
            <span>
              Waking up the server, this can take up to a minute on the first
              visit...
            </span>
          </div>
        ) : null}

        {apiStatus.checking || authChecking ? (
          <div className="card loading-panel">
            <div className="spinner" aria-hidden="true" />
            <p className="status-title">Loading CampusNotes...</p>
            <p className="muted">Connecting to the college notes feed</p>
          </div>
        ) : isApiDownWhileOnline ? (
          <StatusCard
            error={{
              isNotFound: false,
              title: FRIENDLY_GENERIC_TITLE,
              message: FRIENDLY_GENERIC_MESSAGE,
            }}
            onRetry={initializeApp}
            secondaryAction={
              offlineStats.count > 0 ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleOpenOfflineLibrary("")}
                >
                  Open Offline Library ({offlineStats.count})
                </button>
              ) : null
            }
            asPage
          />
        ) : showAuthScreen ? (
          <AuthForm
            key={authMode}
            initialMode={authMode}
            promptMessage={
              authPrompt ||
              (route.name === "profile"
                ? "Log in or sign up to view your profile."
                : route.name === "admin"
                  ? "Log in with an administrator account."
                  : route.name === "saved"
                    ? "Log in or sign up to view your saved posts."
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
        ) : route.name === "admin" && user ? (
          <AdminPage
            currentUser={user}
            onBack={() => navigate("/")}
            onToast={showToast}
            onApiUnreachable={markApiUnreachable}
            onOpenPost={handleOpenPostDetail}
          />
        ) : route.name === "offline" ? (
          <OfflinePage
            items={offlineItems}
            stats={offlineStats}
            loading={offlineLoading}
            selectedPostId={selectedOfflinePostId}
            onSelectPost={setSelectedOfflinePostId}
            onRemoveItem={handleRemoveOffline}
            onClearAll={handleClearAllOffline}
            onBackToFeed={() => navigate("/")}
          />
        ) : route.name === "upload" && user ? (
          <UploadForm
            user={user}
            isOnline={isOnline}
            filterOptions={filterOptions}
            onUploaded={handleUploaded}
            onQueueOffline={handleQueueOfflineUpload}
            onCancel={() => navigate("/")}
            onApiUnreachable={markApiUnreachable}
            createPostFn={createPost}
          />
        ) : route.name === "saved" && user ? (
          <SavedPage
            posts={savedPosts}
            loading={savedLoading}
            error={savedError}
            user={user}
            isOnline={isOnline}
            offlineIds={offlineIds}
            offlineProgressMap={offlineProgressMap}
            onRetry={loadSavedPostsData}
            onOpenUser={handleOpenPublicUser}
            onOpenPost={handleOpenPostDetail}
            onOpenComments={handleOpenComments}
            onLikePost={handleToggleLike}
            onSavePost={handleToggleSave}
            onSaveOffline={handleSaveOffline}
            onRemoveOffline={handleRemoveOffline}
            onOpenOffline={handleOpenOfflineLibrary}
            onEditPost={(post) => setEditingPost(post)}
            onArchivePost={handleToggleArchive}
            onDeletePost={(post) => setDeletingPost(post)}
            onReportPost={handleOpenReportPost}
            onBackToFeed={() => navigate("/")}
          />
        ) : route.name === "profile" && user ? (
          <ProfilePage
            user={user}
            stats={profileStats}
            isOnline={isOnline}
            filterOptions={filterOptions}
            offlineIds={offlineIds}
            offlineProgressMap={offlineProgressMap}
            outboxItems={outboxItems}
            syncingOutbox={syncingOutbox}
            onRetryOutboxItem={handleRetryOutboxItem}
            onRemoveOutboxItem={handleRemoveOutboxItem}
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
            onOpenPost={handleOpenPostDetail}
            onOpenComments={handleOpenComments}
            onLikePost={handleToggleLike}
            onSavePost={handleToggleSave}
            onSaveOffline={handleSaveOffline}
            onRemoveOffline={handleRemoveOffline}
            onOpenOffline={handleOpenOfflineLibrary}
            onEditPost={(post) => setEditingPost(post)}
            onArchivePost={handleToggleArchive}
            onDeletePost={(post) => setDeletingPost(post)}
            onGoUpload={handleOpenUpload}
            onOpenAdmin={() => navigate("/admin")}
            showInstallOption={pwaInstall.canShowProfileInstall}
            onInstallApp={handleInstallFromProfile}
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
            isOnline={isOnline}
            offlineIds={offlineIds}
            offlineProgressMap={offlineProgressMap}
            onBack={() => navigate("/")}
            onRetry={() => loadPublicProfileData(route.userId)}
            onOpenUser={handleOpenPublicUser}
            onOpenPost={handleOpenPostDetail}
            onOpenComments={handleOpenComments}
            onLikePost={handleToggleLike}
            onSavePost={handleToggleSave}
            onSaveOffline={handleSaveOffline}
            onRemoveOffline={handleRemoveOffline}
            onOpenOffline={handleOpenOfflineLibrary}
            onEditPost={(post) => setEditingPost(post)}
            onArchivePost={handleToggleArchive}
            onDeletePost={(post) => setDeletingPost(post)}
            onReportPost={handleOpenReportPost}
          />
        ) : route.name === "post-detail" ? (
          <PostDetailPage
            post={detailPost}
            loading={detailLoading}
            error={detailError}
            currentUser={user}
            isOnline={isOnline}
            isOfflineSaved={Boolean(detailPost && offlineIds.has(String(detailPost.id)))}
            offlineProgress={detailPost ? offlineProgressMap[detailPost.id] ?? null : null}
            offlineRecord={activeOfflineRecord}
            onBack={() => navigate("/")}
            onRetry={() => loadPostDetailData(route.postId)}
            onOpenUser={handleOpenPublicUser}
            onOpenComments={handleOpenComments}
            onLikePost={handleToggleLike}
            onSavePost={handleToggleSave}
            onSaveOffline={handleSaveOffline}
            onRemoveOffline={handleRemoveOffline}
            onOpenOffline={handleOpenOfflineLibrary}
            onEditPost={(post) => setEditingPost(post)}
            onArchivePost={handleToggleArchive}
            onDeletePost={(post) => setDeletingPost(post)}
            onReportPost={handleOpenReportPost}
          />
        ) : route.name === "not-found" ? (
          <StatusCard
            error={{
              isNotFound: true,
              title: FRIENDLY_NOT_FOUND_TITLE,
              message: FRIENDLY_NOT_FOUND_MESSAGE,
            }}
            onGoFeed={() => navigate("/")}
            asPage
          />
        ) : (
          <div className="profile-stack">
            {!user ? (
              <div className="welcome-strip" style={{ marginBottom: 0 }}>
                <div>
                  <strong>Share &amp; discover campus notes</strong>
                  <p className="muted">
                    Log in or sign up to post, like, save, and comment.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!isOnline}
                  title={!isOnline ? "Unavailable while offline" : undefined}
                  onClick={() => openAuth("signup")}
                >
                  Join Now
                </button>
              </div>
            ) : null}

            <StoryBar
              user={user}
              isOnline={isOnline}
              groups={storyGroups}
              loading={storiesLoading}
              error={storiesError}
              myActiveCount={myActiveStoriesCount}
              unreadRepliesCount={myUnreadRepliesCount}
              dailyLimit={storyDailyLimit}
              onRetry={() => loadStories()}
              onCreateStory={handleOpenCreateStory}
              onOpenGroup={(gIdx, sIdx) =>
                setStoryViewerState({ open: true, groupIndex: gIdx, storyIndex: sIdx })
              }
            />

            <FeedControls
              searchInput={searchInput}
              onSearchChange={setSearchInput}
              filters={filters}
              onFilterChange={handleFilterChange}
              sort={sort}
              onSortChange={setSort}
              filterOptions={filterOptions}
              onClearAll={handleClearAllFilters}
              total={feedTotal}
              showUploadCta={Boolean(user)}
              onUploadClick={handleOpenUpload}
            />

            <FeedList
              posts={posts}
              loading={postsLoading}
              error={postsError}
              user={user}
              isOnline={isOnline}
              offlineIds={offlineIds}
              offlineProgressMap={offlineProgressMap}
              onRetry={() => loadFeed({ page: 1, append: false })}
              onGoUpload={handleOpenUpload}
              onGoAuth={() => openAuth("signup")}
              onOpenUser={handleOpenPublicUser}
              onOpenPost={handleOpenPostDetail}
              onOpenComments={handleOpenComments}
              onLikePost={handleToggleLike}
              onSavePost={handleToggleSave}
              onSaveOffline={handleSaveOffline}
              onRemoveOffline={handleRemoveOffline}
              onOpenOffline={handleOpenOfflineLibrary}
              onEditPost={(post) => setEditingPost(post)}
              onArchivePost={handleToggleArchive}
              onDeletePost={(post) => setDeletingPost(post)}
              onReportPost={handleOpenReportPost}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={handleClearAllFilters}
              hasMore={feedHasMore}
              loadingMore={loadingMore}
              onLoadMore={() => loadFeed({ page: feedPage + 1, append: true })}
            />
          </div>
        )}
      </main>

      {!isApiDownWhileOnline && !apiStatus.checking ? (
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
              className={`nav-tab ${route.name === "saved" ? "active" : ""}`}
              onClick={handleOpenSaved}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
              <span>Saved</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${route.name === "offline" ? "active" : ""}`}
              onClick={() => handleOpenOfflineLibrary("")}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Offline</span>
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

      <CommentSheet
        post={commentSheetPost}
        comments={sheetComments}
        loading={sheetCommentsLoading}
        error={sheetCommentsError}
        currentUser={user}
        isOnline={isOnline}
        modalOpenAbove={Boolean(reportTarget || editingPost || deletingPost)}
        onClose={handleCloseComments}
        onRetry={() => commentSheetPost && loadSheetComments(commentSheetPost)}
        onOpenUser={(uid) => {
          handleCloseComments();
          handleOpenPublicUser(uid);
        }}
        onReportComment={handleOpenReportComment}
        onAddComment={handleAddComment}
        onDeleteComment={handleDeleteComment}
        onRequireLogin={() => {
          handleCloseComments();
          openAuth(
            "login",
            "Log in to add a comment.",
            window.location.pathname
          );
        }}
      />

      <EditPostModal
        post={editingPost}
        onSave={handleEditPostSave}
        onCancel={() => setEditingPost(null)}
      />

      <ReportModal
        target={reportTarget}
        onSubmit={handleSubmitReport}
        onCancel={() => setReportTarget(null)}
      />

      <CreateStoryModal
        open={createStoryOpen}
        isOnline={isOnline}
        myActiveCount={myActiveStoriesCount}
        dailyLimit={storyDailyLimit}
        onCreated={handleStoryCreated}
        onClose={() => setCreateStoryOpen(false)}
      />

      <StoryViewer
        groups={storyGroups}
        groupIndex={storyViewerState.groupIndex}
        storyIndex={storyViewerState.storyIndex}
        open={storyViewerState.open}
        currentUser={user}
        isOnline={isOnline}
        modalOpenAbove={Boolean(deletingStory || deletingStoryReply || reportTarget)}
        onNavigate={(nextGroupIdx, nextStoryIdx) =>
          setStoryViewerState({
            open: true,
            groupIndex: nextGroupIdx,
            storyIndex: nextStoryIdx,
          })
        }
        onClose={() =>
          setStoryViewerState({ open: false, groupIndex: 0, storyIndex: 0 })
        }
        onStoryDisplayed={handleStoryDisplayed}
        onLikeStory={handleToggleLikeStory}
        onSendReply={handleSendStoryReply}
        onRepliesRead={handleStoryRepliesRead}
        onSyncStoryCounts={handleStoryCountsSync}
        onDeleteReply={(reply) => setDeletingStoryReply(reply)}
        onReportReply={handleOpenReportStoryReply}
        onDeleteStory={(story) => setDeletingStory(story)}
        onReportStory={handleOpenReportStory}
        onViewersSheetChange={handleStoryViewersSheetChange}
        deletedReplyId={lastDeletedReplyId}
      />

      <ConfirmModal
        open={Boolean(deletingStoryReply)}
        title="Delete Reply?"
        message="This private reply will be permanently removed."
        confirmLabel="Delete"
        danger
        loading={deleteStoryReplyLoading}
        onConfirm={handleConfirmDeleteStoryReply}
        onCancel={() => {
          if (!deleteStoryReplyLoading) setDeletingStoryReply(null);
        }}
      />

      <ConfirmModal
        open={Boolean(deletingStory)}
        title="Delete Story?"
        message="This cannot be undone. Your story will be removed immediately."
        confirmLabel="Delete"
        danger
        loading={deleteStoryLoading}
        onConfirm={handleConfirmDeleteStory}
        onCancel={() => {
          if (!deleteStoryLoading) setDeletingStory(null);
        }}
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
