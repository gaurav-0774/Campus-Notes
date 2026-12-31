import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchStoryLikes,
  fetchStoryReplies,
  fetchStoryViewers,
  resolveFileUrl,
} from "../api/api.js";
import { getFriendlyError, logDevError } from "../utils/errors.js";
import {
  formatStoryTag,
  formatStoryTimeShort,
  getStoryGradientCss,
  STORY_DURATION_MS,
} from "../utils/storyUtils.js";
import { formatRelativeTime } from "../utils/time.js";
import Avatar from "./Avatar.jsx";

const HOLD_THRESHOLD_MS = 180;
const DOUBLE_TAP_WINDOW_MS = 260;
const DOUBLE_TAP_MAX_DIST_PX = 64;
const HORIZONTAL_SWIPE_LOCK_PX = 10;
const SWIPE_DISTANCE_RATIO = 0.25; // 25% of viewer width
const SWIPE_FLICK_VELOCITY = 0.45; // px/ms
const SWIPE_FLICK_MIN_PX = 28;
const SLIDE_MS = 300;
const CROSSFADE_MS = 150;
const TAP_FLASH_MS = 220;
const BIG_HEART_MS = 700;
const REDUCED_MOTION_FADE_MS = 150;
const REPLY_MAX_CHARS = 200;

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return undefined;
    const onChange = (event) => setReduced(Boolean(event.matches));
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}

function HeartIcon({ filled = false, size = 20 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
}

function EyeIcon({ size = 16 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function ReplyIcon({ size = 15 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function StoryPanel({
  group,
  story,
  storyIdx,
  progress,
  isActivePanel,
  imageReady,
  imageError,
  imgRef,
  onImageLoad,
  onImageError,
  isOwn,
  isOnline,
  menuOpen,
  menuRef,
  onToggleMenu,
  onDeleteStory,
  onReportStory,
  onClose,
  onOpenInsights,
  // Non-owner reply & like bar
  replyText,
  onReplyTextChange,
  onReplyFocus,
  onReplyBlur,
  onReplySubmit,
  replySubmitting,
  replyError,
  replyInputRef,
  likePopKey,
  onHeartClick,
  keyboardOffset,
}) {
  if (!group || !story) return null;

  const mediaUrl = story.type === "image" ? resolveFileUrl(story.mediaUrl) : "";
  const tagText = formatStoryTag(story.tag);
  const offlineTitle = "Connect to the internet to like or reply";

  return (
    <div
      className="story-panel-inner"
      data-story-user={group.user?.name || ""}
      data-story-id={story.id}
    >
      {/* Top progress bars & header */}
      <div className="story-viewer-top">
        <div className="story-progress-row" aria-label="Story progress">
          {group.stories.map((item, idx) => {
            const fillWidth =
              idx < storyIdx
                ? 100
                : idx === storyIdx
                  ? Math.round(progress * 1000) / 10
                  : 0;
            return (
              <div key={item.id} className="story-progress-track">
                <div
                  className="story-progress-fill"
                  style={{ width: `${fillWidth}%` }}
                />
              </div>
            );
          })}
        </div>

        <header
          className="story-viewer-header"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <div className="story-viewer-author">
            <Avatar
              name={group.user?.name}
              src={group.user?.avatar}
              size="sm"
            />
            <div className="story-viewer-author-meta">
              <span className="story-viewer-name">{group.user?.name}</span>
              <span className="story-viewer-time">
                {formatStoryTimeShort(story.createdAt)}
              </span>
            </div>
          </div>

          {isActivePanel ? (
            <div className="story-viewer-actions">
              <div className="menu-wrapper" ref={menuRef}>
                <button
                  type="button"
                  className="story-icon-btn"
                  aria-label="Story options"
                  aria-expanded={menuOpen}
                  onClick={onToggleMenu}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                    <circle cx="12" cy="5" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="12" cy="19" r="2" />
                  </svg>
                </button>

                {menuOpen ? (
                  <div className="post-menu-dropdown story-menu-dropdown" role="menu">
                    {isOwn ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="post-menu-item danger"
                        onClick={() => {
                          onToggleMenu(false);
                          onDeleteStory?.(story);
                        }}
                      >
                        Delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        className="post-menu-item danger"
                        onClick={() => {
                          onToggleMenu(false);
                          onReportStory?.(story);
                        }}
                      >
                        Report
                      </button>
                    )}
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                className="story-icon-btn"
                aria-label="Close story viewer"
                onClick={onClose}
              >
                ×
              </button>
            </div>
          ) : null}
        </header>
      </div>

      {/* Main story content */}
      <div
        className="story-viewer-content"
        style={
          story.type === "text"
            ? { background: getStoryGradientCss(story.bg) }
            : undefined
        }
      >
        {story.type === "image" ? (
          <>
            {isActivePanel && !imageReady && !imageError ? (
              <div className="story-media-loading" aria-live="polite">
                <div className="spinner" aria-hidden="true" />
              </div>
            ) : null}
            {isActivePanel && imageError ? (
              <div className="story-media-error">
                <p>Couldn&apos;t load this story image.</p>
              </div>
            ) : (
              <img
                ref={isActivePanel ? imgRef : undefined}
                key={story.id}
                src={mediaUrl}
                alt={story.caption || `${group.user?.name}'s story`}
                className={`story-viewer-image ${
                  !isActivePanel || imageReady ? "visible" : ""
                }`}
                draggable={false}
                onLoad={isActivePanel ? onImageLoad : undefined}
                onError={isActivePanel ? onImageError : undefined}
              />
            )}
          </>
        ) : (
          <div className="story-viewer-text-wrap">
            <p className="story-viewer-text">{story.text}</p>
          </div>
        )}

        {tagText || story.caption ? (
          <div className="story-viewer-overlay">
            {tagText ? <span className="story-tag-chip">{tagText}</span> : null}
            {story.caption ? (
              <p className="story-viewer-caption">{story.caption}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Bottom bar: owner insights OR non-owner reply input + heart */}
      {isActivePanel && isOwn ? (
        <footer
          className="story-viewer-footer"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="story-insights-btn"
            onClick={() => onOpenInsights?.("viewers")}
            aria-label={`Viewers ${story.viewersCount ?? 0}, Likes ${story.likeCount ?? 0}, Replies ${story.repliesCount ?? 0}`}
          >
            <span className="story-insight-stat">
              <EyeIcon size={16} />
              <span>{story.viewersCount ?? 0}</span>
            </span>
            <span className="story-insight-sep" aria-hidden="true">·</span>
            <span className="story-insight-stat">
              <HeartIcon filled={Boolean(story.likeCount > 0)} size={15} />
              <span>{story.likeCount ?? 0}</span>
            </span>
            <span className="story-insight-sep" aria-hidden="true">·</span>
            <span className="story-insight-stat">
              <ReplyIcon size={14} />
              <span>{story.repliesCount ?? 0}</span>
              {story.unreadRepliesCount > 0 ? (
                <span className="story-insight-unread-dot" aria-hidden="true" />
              ) : null}
            </span>
          </button>
        </footer>
      ) : null}

      {isActivePanel && !isOwn ? (
        <footer
          className="story-viewer-footer story-reply-footer"
          style={
            keyboardOffset > 0
              ? { bottom: `${keyboardOffset}px` }
              : undefined
          }
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          {replyError ? (
            <p className="story-reply-error" role="alert">
              {replyError}
            </p>
          ) : null}
          <form className="story-reply-bar" onSubmit={onReplySubmit} noValidate>
            <input
              ref={replyInputRef}
              type="text"
              className="story-reply-input"
              maxLength={REPLY_MAX_CHARS}
              placeholder={isOnline ? "Send message..." : "Offline — replies paused"}
              aria-label="Send message"
              value={replyText}
              disabled={!isOnline || replySubmitting}
              title={!isOnline ? offlineTitle : undefined}
              onFocus={onReplyFocus}
              onBlur={onReplyBlur}
              onChange={(e) => onReplyTextChange(e.target.value)}
            />
            {replyText.trim() ? (
              <button
                type="submit"
                className="story-send-btn"
                disabled={!isOnline || replySubmitting}
                title={!isOnline ? offlineTitle : "Send reply"}
              >
                {replySubmitting ? "..." : "Send"}
              </button>
            ) : null}
            <button
              type="button"
              className={`story-heart-btn ${story.liked ? "liked" : ""}`}
              aria-label={story.liked ? "Unlike story" : "Like story"}
              aria-pressed={Boolean(story.liked)}
              disabled={!isOnline}
              title={!isOnline ? offlineTitle : story.liked ? "Unlike" : "Like"}
              onClick={onHeartClick}
            >
              <span
                key={likePopKey}
                className={likePopKey > 0 ? "story-heart-pop" : ""}
              >
                <HeartIcon filled={Boolean(story.liked)} size={22} />
              </span>
            </button>
          </form>
        </footer>
      ) : null}
    </div>
  );
}

export default function StoryViewer({
  groups = [],
  groupIndex = 0,
  storyIndex = 0,
  open = false,
  currentUser,
  isOnline = true,
  modalOpenAbove = false,
  onNavigate,
  onClose,
  onStoryDisplayed,
  onLikeStory,
  onSendReply,
  onRepliesRead,
  onSyncStoryCounts,
  onDeleteReply,
  onReportReply,
  onDeleteStory,
  onReportStory,
  onViewersSheetChange,
  deletedReplyId = "",
}) {
  const prefersReducedMotion = usePrefersReducedMotion();

  const [progress, setProgress] = useState(0); // 0..1
  const [isHolding, setIsHolding] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState(false);

  // Horizontal dual-panel drag & slide state (no vertical gestures).
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [slideState, setSlideState] = useState(null);
  const [crossfadePrev, setCrossfadePrev] = useState(null);
  const [incomingStoryFade, setIncomingStoryFade] = useState(false);
  const [reducedFadeOut, setReducedFadeOut] = useState(false);
  const [tapFlash, setTapFlash] = useState(null);

  // Like / double-tap / reply state
  const [likePopKey, setLikePopKey] = useState(0);
  const [bigHeartKey, setBigHeartKey] = useState(0);
  const [replyText, setReplyText] = useState("");
  const [replyFocused, setReplyFocused] = useState(false);
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyError, setReplyError] = useState("");
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  // Owner 3-tab Insights bottom sheet (Viewers / Likes / Replies)
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [insightsTab, setInsightsTab] = useState("viewers");
  const [viewers, setViewers] = useState([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersError, setViewersError] = useState("");
  const [likesList, setLikesList] = useState([]);
  const [likesLoading, setLikesLoading] = useState(false);
  const [likesError, setLikesError] = useState("");
  const [repliesList, setRepliesList] = useState([]);
  const [repliesLoading, setRepliesLoading] = useState(false);
  const [repliesError, setRepliesError] = useState("");

  const elapsedRef = useRef(0);
  const lastFrameRef = useRef(null);
  const rafRef = useRef(null);
  const holdTimerRef = useRef(null);
  const singleTapTimerRef = useRef(null);
  const lastTapRef = useRef(null);
  const transitionTimerRef = useRef(null);
  const flashTimerRef = useRef(null);
  const bigHeartTimerRef = useRef(null);
  const pointerStateRef = useRef(null);
  const isTransitioningRef = useRef(false);
  const touchStartRef = useRef(null);
  const stageRef = useRef(null);
  const menuRef = useRef(null);
  const imgRef = useRef(null);
  const replyInputRef = useRef(null);
  const markedSeenIdsRef = useRef(new Set());
  const viewersReqRef = useRef(0);
  const likesReqRef = useRef(0);
  const repliesReqRef = useRef(0);
  const flashSeqRef = useRef(0);

  const currentGroup = open ? groups[groupIndex] || null : null;
  const currentStory = currentGroup?.stories?.[storyIndex] || null;
  const isOwn = Boolean(
    currentUser?.id &&
      currentStory?.user?.id &&
      String(currentUser.id) === String(currentStory.user.id)
  );

  const nextGroup = open && groupIndex + 1 < groups.length ? groups[groupIndex + 1] : null;
  const prevGroup = open && groupIndex > 0 ? groups[groupIndex - 1] : null;

  const nextTargetStoryIdx =
    slideState?.kind === "user" && slideState.dir === "next"
      ? slideState.targetStoryIdx
      : 0;
  const prevTargetStoryIdx =
    slideState?.kind === "user" && slideState.dir === "prev"
      ? slideState.targetStoryIdx
      : Math.max(0, (prevGroup?.stories?.length || 1) - 1);

  const nextStoryObj = nextGroup?.stories?.[nextTargetStoryIdx] || null;
  const prevStoryObj = prevGroup?.stories?.[prevTargetStoryIdx] || null;

  // Remove deleted reply immediately from open owner Replies tab.
  useEffect(() => {
    if (!deletedReplyId) return;
    setRepliesList((prev) => prev.filter((item) => item.id !== deletedReplyId));
  }, [deletedReplyId]);

  // Track mobile keyboard height using visualViewport so reply input stays above it.
  useEffect(() => {
    if (!open || !window.visualViewport) {
      setKeyboardOffset(0);
      return undefined;
    }

    function updateOffset() {
      const vv = window.visualViewport;
      if (!vv) return;
      const diff = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKeyboardOffset(diff > 60 ? diff : 0);
    }

    updateOffset();
    window.visualViewport.addEventListener("resize", updateOffset);
    window.visualViewport.addEventListener("scroll", updateOffset);
    return () => {
      window.visualViewport?.removeEventListener("resize", updateOffset);
      window.visualViewport?.removeEventListener("scroll", updateOffset);
    };
  }, [open]);

  // Expose overlay state so Android back closes insights sheet / menu first, then viewer.
  useEffect(() => {
    onViewersSheetChange?.(insightsOpen || menuOpen, () => {
      if (insightsOpen) {
        setInsightsOpen(false);
        return true;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return true;
      }
      return false;
    });
  }, [insightsOpen, menuOpen, onViewersSheetChange]);

  const cancelPendingSingleTap = useCallback(() => {
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
  }, []);

  const triggerTapFlash = useCallback((side) => {
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    const key = ++flashSeqRef.current;
    setTapFlash({ side, key });
    flashTimerRef.current = setTimeout(() => {
      setTapFlash((prev) => (prev?.key === key ? null : prev));
      flashTimerRef.current = null;
    }, TAP_FLASH_MS);
  }, []);

  const triggerBigHeart = useCallback(() => {
    if (bigHeartTimerRef.current) {
      clearTimeout(bigHeartTimerRef.current);
      bigHeartTimerRef.current = null;
    }
    const nextKey = Date.now();
    setBigHeartKey(nextKey);
    bigHeartTimerRef.current = setTimeout(() => {
      setBigHeartKey((prev) => (prev === nextKey ? 0 : prev));
      bigHeartTimerRef.current = null;
    }, BIG_HEART_MS);
  }, []);

  const clearTransitionTimers = useCallback(() => {
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const finishUserSwitch = useCallback(
    (targetGroupIdx, targetStoryIdx) => {
      clearTransitionTimers();
      setDragX(0);
      setIsDragging(false);
      setSlideState(null);
      setReducedFadeOut(false);
      elapsedRef.current = 0;
      lastFrameRef.current = null;
      setProgress(0);
      onNavigate(targetGroupIdx, targetStoryIdx);
      isTransitioningRef.current = false;
    },
    [clearTransitionTimers, onNavigate]
  );

  const startUserTransition = useCallback(
    (targetGroupIdx, targetStoryIdx, direction) => {
      if (isTransitioningRef.current) return;
      isTransitioningRef.current = true;
      cancelPendingSingleTap();
      setMenuOpen(false);
      setIsHolding(false);
      setIsDragging(false);
      clearTransitionTimers();

      if (prefersReducedMotion) {
        setReducedFadeOut(true);
        setSlideState({
          kind: "fade",
          dir: direction,
          targetGroupIdx,
          targetStoryIdx,
        });
        transitionTimerRef.current = setTimeout(() => {
          finishUserSwitch(targetGroupIdx, targetStoryIdx);
        }, REDUCED_MOTION_FADE_MS);
        return;
      }

      setSlideState({
        kind: "user",
        dir: direction,
        targetGroupIdx,
        targetStoryIdx,
      });
      transitionTimerRef.current = setTimeout(() => {
        finishUserSwitch(targetGroupIdx, targetStoryIdx);
      }, SLIDE_MS);
    },
    [cancelPendingSingleTap, clearTransitionTimers, finishUserSwitch, prefersReducedMotion]
  );

  const snapBackToCurrent = useCallback(
    (lastDx = 0) => {
      if (isTransitioningRef.current) return;
      isTransitioningRef.current = true;
      const snapSide = lastDx > 0 ? "prev" : lastDx < 0 ? "next" : "none";
      setIsDragging(false);
      setDragX(0);
      setSlideState({ kind: "user", dir: "snap", snapSide });
      clearTransitionTimers();
      transitionTimerRef.current = setTimeout(() => {
        setSlideState(null);
        isTransitioningRef.current = false;
        transitionTimerRef.current = null;
      }, prefersReducedMotion ? 1 : SLIDE_MS);
    },
    [clearTransitionTimers, prefersReducedMotion]
  );

  const crossfadeToSameUserStory = useCallback(
    (nextStoryIdx) => {
      if (isTransitioningRef.current || !currentGroup || !currentStory) return;
      isTransitioningRef.current = true;
      cancelPendingSingleTap();
      setMenuOpen(false);
      setIsHolding(false);
      clearTransitionTimers();

      const outgoing = { group: currentGroup, story: currentStory, storyIdx: storyIndex };
      setCrossfadePrev(outgoing);
      setIncomingStoryFade(true);
      elapsedRef.current = 0;
      lastFrameRef.current = null;
      setProgress(0);
      onNavigate(groupIndex, nextStoryIdx);

      transitionTimerRef.current = setTimeout(() => {
        setCrossfadePrev(null);
        setIncomingStoryFade(false);
        isTransitioningRef.current = false;
        transitionTimerRef.current = null;
      }, CROSSFADE_MS);
    },
    [cancelPendingSingleTap, clearTransitionTimers, currentGroup, currentStory, groupIndex, onNavigate, storyIndex]
  );

  const restartCurrentStory = useCallback(() => {
    elapsedRef.current = 0;
    lastFrameRef.current = null;
    setProgress(0);
  }, []);

  const goNext = useCallback(() => {
    if (isTransitioningRef.current) return;
    if (!currentGroup) {
      onClose();
      return;
    }
    if (storyIndex + 1 < currentGroup.stories.length) {
      crossfadeToSameUserStory(storyIndex + 1);
      return;
    }
    if (groupIndex + 1 < groups.length) {
      startUserTransition(groupIndex + 1, 0, "next");
      return;
    }
    onClose();
  }, [
    crossfadeToSameUserStory,
    currentGroup,
    groupIndex,
    groups.length,
    onClose,
    startUserTransition,
    storyIndex,
  ]);

  const goPrev = useCallback(() => {
    if (isTransitioningRef.current) return;
    if (storyIndex > 0) {
      crossfadeToSameUserStory(storyIndex - 1);
      return;
    }
    if (groupIndex > 0) {
      const prevLen = groups[groupIndex - 1]?.stories?.length || 1;
      startUserTransition(groupIndex - 1, Math.max(0, prevLen - 1), "prev");
      return;
    }
    restartCurrentStory();
  }, [
    crossfadeToSameUserStory,
    groupIndex,
    groups,
    restartCurrentStory,
    startUserTransition,
    storyIndex,
  ]);

  const swipeNextUser = useCallback(() => {
    if (groupIndex + 1 < groups.length) {
      startUserTransition(groupIndex + 1, 0, "next");
    } else {
      snapBackToCurrent(-1);
    }
  }, [groupIndex, groups.length, snapBackToCurrent, startUserTransition]);

  const swipePrevUser = useCallback(() => {
    if (groupIndex > 0) {
      const prevLen = groups[groupIndex - 1]?.stories?.length || 1;
      startUserTransition(groupIndex - 1, Math.max(0, prevLen - 1), "prev");
    } else {
      snapBackToCurrent(1);
    }
  }, [groupIndex, groups, snapBackToCurrent, startUserTransition]);

  // Reset per-story state when active story changes.
  useEffect(() => {
    elapsedRef.current = 0;
    lastFrameRef.current = null;
    setProgress(0);
    setMenuOpen(false);
    setInsightsOpen(false);
    setReplyText("");
    setReplyError("");
    setReplyFocused(false);
    setImageError(false);
    setImageReady(currentStory?.type !== "image");
    lastTapRef.current = null;
    cancelPendingSingleTap();
  }, [currentStory?.id, currentStory?.type, cancelPendingSingleTap]);

  // Reset session state when viewer closes.
  useEffect(() => {
    if (!open) {
      markedSeenIdsRef.current.clear();
      clearTransitionTimers();
      cancelPendingSingleTap();
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (bigHeartTimerRef.current) clearTimeout(bigHeartTimerRef.current);
      isTransitioningRef.current = false;
      pointerStateRef.current = null;
      lastTapRef.current = null;
      setMenuOpen(false);
      setInsightsOpen(false);
      setIsHolding(false);
      setDragX(0);
      setIsDragging(false);
      setSlideState(null);
      setCrossfadePrev(null);
      setIncomingStoryFade(false);
      setReducedFadeOut(false);
      setTapFlash(null);
      setBigHeartKey(0);
      setReplyText("");
      setReplyFocused(false);
      setReplyError("");
      setKeyboardOffset(0);
    }
  }, [cancelPendingSingleTap, clearTransitionTimers, open]);

  // Mark text stories seen only when active and settled.
  const isSettled = !slideState && !reducedFadeOut;
  useEffect(() => {
    if (!open || !isSettled || !currentStory || currentStory.type !== "text") return;
    if (markedSeenIdsRef.current.has(currentStory.id)) return;
    markedSeenIdsRef.current.add(currentStory.id);
    onStoryDisplayed?.(currentStory);
  }, [open, isSettled, currentStory, onStoryDisplayed]);

  // Handle instant/preloaded cached images where complete is already true.
  useEffect(() => {
    if (!open || !isSettled || !currentStory || currentStory.type !== "image") return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImageReady(true);
      if (!markedSeenIdsRef.current.has(currentStory.id)) {
        markedSeenIdsRef.current.add(currentStory.id);
        onStoryDisplayed?.(currentStory);
      }
    }
  }, [open, isSettled, currentStory, onStoryDisplayed]);

  // Preload neighbor images.
  useEffect(() => {
    if (!open || !currentGroup) return;
    const urls = new Set();
    const sameUserNext = currentGroup.stories?.[storyIndex + 1];
    const sameUserPrev = storyIndex > 0 ? currentGroup.stories?.[storyIndex - 1] : null;
    if (sameUserNext?.type === "image" && sameUserNext.mediaUrl) {
      urls.add(resolveFileUrl(sameUserNext.mediaUrl));
    }
    if (sameUserPrev?.type === "image" && sameUserPrev.mediaUrl) {
      urls.add(resolveFileUrl(sameUserPrev.mediaUrl));
    }
    if (nextGroup?.stories?.[0]?.type === "image" && nextGroup.stories[0].mediaUrl) {
      urls.add(resolveFileUrl(nextGroup.stories[0].mediaUrl));
    }
    const prevLast = prevGroup?.stories?.[prevGroup.stories.length - 1];
    if (prevLast?.type === "image" && prevLast.mediaUrl) {
      urls.add(resolveFileUrl(prevLast.mediaUrl));
    }
    for (const url of urls) {
      const preload = new Image();
      preload.src = url;
    }
  }, [open, currentGroup, nextGroup, prevGroup, storyIndex]);

  // Lock background page scroll while viewer is open & handle Escape / Arrow keys.
  useEffect(() => {
    if (!open) return undefined;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.documentElement.style.overscrollBehavior = "none";
    document.body.style.overscrollBehavior = "none";

    function onKeyDown(event) {
      if (modalOpenAbove) return;
      const inInput =
        event.target?.tagName === "INPUT" || event.target?.tagName === "TEXTAREA";

      if (event.key === "Escape") {
        if (insightsOpen) {
          setInsightsOpen(false);
        } else if (menuOpen) {
          setMenuOpen(false);
        } else if (inInput) {
          replyInputRef.current?.blur();
        } else {
          onClose();
        }
      } else if (
        event.key === "ArrowRight" &&
        !insightsOpen &&
        !menuOpen &&
        !inInput
      ) {
        triggerTapFlash("right");
        goNext();
      } else if (
        event.key === "ArrowLeft" &&
        !insightsOpen &&
        !menuOpen &&
        !inInput
      ) {
        triggerTapFlash("left");
        goPrev();
      }
    }
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, modalOpenAbove, insightsOpen, menuOpen, onClose, goNext, goPrev, triggerTapFlash]);

  // Block browser horizontal back-swipe / pull-to-refresh inside viewer (allow sheet & footer input).
  useEffect(() => {
    if (!open) return undefined;
    const stageEl = stageRef.current;
    if (!stageEl) return undefined;

    function onTouchStart(event) {
      if (event.target.closest(".story-viewers-sheet, .story-viewer-footer")) return;
      const touch = event.touches?.[0];
      if (!touch) return;
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }

    function onTouchMove(event) {
      if (event.target.closest(".story-viewers-sheet, .story-viewer-footer")) return;
      const start = touchStartRef.current;
      const touch = event.touches?.[0];
      if (!start || !touch) return;
      const dx = Math.abs(touch.clientX - start.x);
      const dy = Math.abs(touch.clientY - start.y);
      if (dx > 5 || dy > 5) {
        event.preventDefault();
      }
    }

    function onTouchEnd() {
      touchStartRef.current = null;
    }

    stageEl.addEventListener("touchstart", onTouchStart, { passive: true });
    stageEl.addEventListener("touchmove", onTouchMove, { passive: false });
    stageEl.addEventListener("touchend", onTouchEnd, { passive: true });
    stageEl.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      stageEl.removeEventListener("touchstart", onTouchStart);
      stageEl.removeEventListener("touchmove", onTouchMove);
      stageEl.removeEventListener("touchend", onTouchEnd);
      stageEl.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [open]);

  // Close 3-dot dropdown on outside tap.
  useEffect(() => {
    if (!menuOpen) return undefined;
    function handleOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", handleOutside);
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, [menuOpen]);

  // Timer pauses on hold, drag, slide/crossfade, menu, insights sheet, reply input focus, keyboard, modal above, or image loading.
  const isPaused =
    !open ||
    !currentStory ||
    isHolding ||
    isDragging ||
    Boolean(slideState) ||
    Boolean(crossfadePrev) ||
    menuOpen ||
    insightsOpen ||
    replyFocused ||
    replySubmitting ||
    keyboardOffset > 0 ||
    modalOpenAbove ||
    (currentStory.type === "image" && !imageReady && !imageError);

  useEffect(() => {
    if (isPaused) {
      lastFrameRef.current = null;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return undefined;
    }

    function tick(now) {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const delta = Math.max(0, now - lastFrameRef.current);
      lastFrameRef.current = now;
      elapsedRef.current += delta;

      const nextProgress = Math.min(1, elapsedRef.current / STORY_DURATION_MS);
      setProgress(nextProgress);

      if (elapsedRef.current >= STORY_DURATION_MS) {
        goNext();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPaused, goNext]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (bigHeartTimerRef.current) clearTimeout(bigHeartTimerRef.current);
    };
  }, []);

  // Loaders for the 3-tab owner Insights sheet.
  const loadViewers = useCallback(async () => {
    if (!currentStory?.id || !isOnline) return;
    const reqId = ++viewersReqRef.current;
    setViewersLoading(true);
    setViewersError("");
    try {
      const data = await fetchStoryViewers(currentStory.id);
      if (reqId !== viewersReqRef.current) return;
      const list = data.viewers || [];
      setViewers(list);
      onSyncStoryCounts?.(currentStory.id, { viewersCount: list.length });
    } catch (err) {
      if (reqId !== viewersReqRef.current) return;
      logDevError("Load story viewers", err);
      setViewersError(getFriendlyError(err));
    } finally {
      if (reqId === viewersReqRef.current) {
        setViewersLoading(false);
      }
    }
  }, [currentStory?.id, isOnline, onSyncStoryCounts]);

  const loadLikes = useCallback(async () => {
    if (!currentStory?.id || !isOnline) return;
    const reqId = ++likesReqRef.current;
    setLikesLoading(true);
    setLikesError("");
    try {
      const data = await fetchStoryLikes(currentStory.id);
      if (reqId !== likesReqRef.current) return;
      const list = data.likes || [];
      setLikesList(list);
      onSyncStoryCounts?.(currentStory.id, { likeCount: list.length });
    } catch (err) {
      if (reqId !== likesReqRef.current) return;
      logDevError("Load story likes", err);
      setLikesError(getFriendlyError(err));
    } finally {
      if (reqId === likesReqRef.current) {
        setLikesLoading(false);
      }
    }
  }, [currentStory?.id, isOnline, onSyncStoryCounts]);

  const loadReplies = useCallback(async () => {
    if (!currentStory?.id || !isOnline) return;
    const reqId = ++repliesReqRef.current;
    setRepliesLoading(true);
    setRepliesError("");
    try {
      const data = await fetchStoryReplies(currentStory.id);
      if (reqId !== repliesReqRef.current) return;
      const list = data.replies || [];
      setRepliesList(list);
      onRepliesRead?.(currentStory.id, list.length);
    } catch (err) {
      if (reqId !== repliesReqRef.current) return;
      logDevError("Load story replies", err);
      setRepliesError(getFriendlyError(err));
    } finally {
      if (reqId === repliesReqRef.current) {
        setRepliesLoading(false);
      }
    }
  }, [currentStory?.id, isOnline, onRepliesRead]);

  function handleOpenInsights(initialTab = "viewers") {
    setMenuOpen(false);
    setInsightsTab(initialTab);
    setInsightsOpen(true);
    if (initialTab === "likes") {
      loadLikes();
    } else if (initialTab === "replies") {
      loadReplies();
    } else {
      loadViewers();
    }
  }

  function handleInsightsTabChange(tab) {
    setInsightsTab(tab);
    if (tab === "viewers") {
      loadViewers();
    } else if (tab === "likes") {
      loadLikes();
    } else if (tab === "replies") {
      loadReplies();
    }
  }

  function handleHeartClick() {
    if (!isOnline || !currentStory || isOwn) return;
    setLikePopKey((k) => k + 1);
    onLikeStory?.(currentStory, { onlyLike: false });
  }

  async function handleReplySubmit(event) {
    event.preventDefault();
    if (!isOnline || !currentStory || isOwn || replySubmitting) return;
    setReplyError("");

    const trimmed = replyText.trim();
    if (!trimmed) {
      setReplyError("Please write a message before sending.");
      return;
    }
    if (trimmed.length > REPLY_MAX_CHARS) {
      setReplyError(`Reply cannot exceed ${REPLY_MAX_CHARS} characters.`);
      return;
    }

    setReplySubmitting(true);
    try {
      await onSendReply?.(currentStory, trimmed);
      setReplyText("");
      setReplyFocused(false);
      replyInputRef.current?.blur();
    } catch (err) {
      logDevError("Send story reply", err);
      setReplyError(getFriendlyError(err));
    } finally {
      setReplySubmitting(false);
    }
  }

  function handleStagePointerDown(event) {
    if (insightsOpen || modalOpenAbove || isTransitioningRef.current) return;
    if (pointerStateRef.current) return;
    if (
      event.target.closest(
        "button, a, input, form, textarea, [role='menu'], .story-viewer-header, .story-viewer-footer, .story-menu-dropdown, .story-viewers-sheet"
      )
    ) {
      return;
    }

    pointerStateRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: Date.now(),
      held: false,
      swipingX: false,
      dragX: 0,
    };

    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support.
    }

    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      if (pointerStateRef.current && !pointerStateRef.current.swipingX) {
        pointerStateRef.current.held = true;
        cancelPendingSingleTap();
        setIsHolding(true);
      }
    }, HOLD_THRESHOLD_MS);
  }

  function handleStagePointerMove(event) {
    const state = pointerStateRef.current;
    if (!state || state.id !== event.pointerId) return;

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;

    if (
      !state.swipingX &&
      Math.abs(dx) > HORIZONTAL_SWIPE_LOCK_PX &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      state.swipingX = true;
      cancelPendingSingleTap();
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      setIsHolding(false);
      setIsDragging(true);
    }

    if (state.swipingX && !prefersReducedMotion) {
      const atStartEdge = groupIndex === 0 && dx > 0;
      const atEndEdge = groupIndex + 1 >= groups.length && dx < 0;
      const nextDragX = atStartEdge || atEndEdge ? dx * 0.25 : dx;
      state.dragX = nextDragX;
      setDragX(nextDragX);
    } else if (state.swipingX) {
      state.dragX = dx;
    }
  }

  function handleStagePointerEnd(event) {
    const state = pointerStateRef.current;
    if (!state || state.id !== event.pointerId) return;

    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const durationMs = Math.max(16, Date.now() - state.startTime);
    const rawDx = event.clientX - state.startX;
    const absDx = Math.abs(rawDx);
    const absDy = Math.abs(event.clientY - state.startY);
    const velocityX = rawDx / durationMs;
    const wasSwipingX = state.swipingX;
    const wasHeld = state.held || durationMs >= HOLD_THRESHOLD_MS;
    const rect = event.currentTarget.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const tapX = event.clientX - rect.left;

    pointerStateRef.current = null;
    setIsHolding(false);

    if (event.type === "pointercancel") {
      if (wasSwipingX) {
        snapBackToCurrent(rawDx);
      } else {
        setIsDragging(false);
        setDragX(0);
      }
      return;
    }

    if (wasSwipingX) {
      const passedDistance = absDx >= width * SWIPE_DISTANCE_RATIO;
      const passedFlick =
        Math.abs(velocityX) >= SWIPE_FLICK_VELOCITY && absDx >= SWIPE_FLICK_MIN_PX;

      if (passedDistance || passedFlick) {
        if (rawDx < 0) {
          swipeNextUser();
        } else {
          swipePrevUser();
        }
      } else {
        snapBackToCurrent(rawDx);
      }
      return;
    }

    setIsDragging(false);
    setDragX(0);

    // If reply input was focused, tapping the story dismisses keyboard / resumes timer.
    if (replyFocused) {
      replyInputRef.current?.blur();
      return;
    }

    if (menuOpen) {
      setMenuOpen(false);
      return;
    }

    if (wasHeld || absDx >= 14 || absDy >= 14 || isTransitioningRef.current) {
      return;
    }

    const side = tapX < width * 0.35 ? "left" : "right";

    // On non-owner online stories, detect double-tap to like with a big centered heart burst.
    if (!isOwn && isOnline) {
      const now = Date.now();
      const prevTap = lastTapRef.current;
      const dist = prevTap
        ? Math.hypot(event.clientX - prevTap.x, event.clientY - prevTap.y)
        : Infinity;

      if (
        prevTap &&
        now - prevTap.time <= DOUBLE_TAP_WINDOW_MS &&
        dist <= DOUBLE_TAP_MAX_DIST_PX
      ) {
        cancelPendingSingleTap();
        lastTapRef.current = null;
        triggerBigHeart();
        setLikePopKey((k) => k + 1);
        onLikeStory?.(currentStory, { onlyLike: true });
        return;
      }

      lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
      cancelPendingSingleTap();
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        lastTapRef.current = null;
        if (isTransitioningRef.current) return;
        triggerTapFlash(side);
        if (side === "left") {
          goPrev();
        } else {
          goNext();
        }
      }, DOUBLE_TAP_WINDOW_MS);
      return;
    }

    // Own story or offline: navigate immediately with zero delay.
    triggerTapFlash(side);
    if (side === "left") {
      goPrev();
    } else {
      goNext();
    }
  }

  if (!open || !currentGroup || !currentStory) return null;

  let trackTransform = "translateX(0px)";
  let trackTransition = "none";

  if (slideState?.kind === "user") {
    trackTransition = `transform ${SLIDE_MS}ms ease-out`;
    if (slideState.dir === "next") {
      trackTransform = "translateX(-100%)";
    } else if (slideState.dir === "prev") {
      trackTransform = "translateX(100%)";
    } else {
      trackTransform = "translateX(0px)";
    }
  } else if (isDragging || dragX !== 0) {
    trackTransition = "none";
    trackTransform = `translateX(${dragX}px)`;
  }

  const showPrevPanel =
    Boolean(prevGroup && prevStoryObj) &&
    !prefersReducedMotion &&
    ((isDragging && dragX > 0) ||
      (slideState?.kind === "user" &&
        (slideState.dir === "prev" ||
          (slideState.dir === "snap" && slideState.snapSide === "prev"))));
  const showNextPanel =
    Boolean(nextGroup && nextStoryObj) &&
    !prefersReducedMotion &&
    ((isDragging && dragX < 0) ||
      (slideState?.kind === "user" &&
        (slideState.dir === "next" ||
          (slideState.dir === "snap" && slideState.snapSide === "next"))));

  const handleActiveImageLoad = () => {
    setImageReady(true);
    if (isSettled && !markedSeenIdsRef.current.has(currentStory.id)) {
      markedSeenIdsRef.current.add(currentStory.id);
      onStoryDisplayed?.(currentStory);
    }
  };

  return (
    <div
      className="story-viewer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${currentGroup.user?.name}'s story`}
    >
      <div
        ref={stageRef}
        className={`story-viewer-stage ${
          reducedFadeOut ? "story-reduced-fade-out" : ""
        }`}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
      >
        <div
          className="story-user-track"
          style={{
            transform: trackTransform,
            transition: trackTransition,
          }}
        >
          {showPrevPanel ? (
            <div className="story-user-panel story-panel-prev" aria-hidden="true">
              <StoryPanel
                group={prevGroup}
                story={prevStoryObj}
                storyIdx={prevTargetStoryIdx}
                progress={0}
                isActivePanel={false}
                imageReady
                imageError={false}
              />
            </div>
          ) : null}

          <div className="story-user-panel story-panel-current">
            {crossfadePrev ? (
              <div className="story-crossfade-out" aria-hidden="true">
                <StoryPanel
                  group={crossfadePrev.group}
                  story={crossfadePrev.story}
                  storyIdx={crossfadePrev.storyIdx}
                  progress={0}
                  isActivePanel={false}
                  imageReady
                  imageError={false}
                />
              </div>
            ) : null}

            <div
              className={`story-active-layer ${
                incomingStoryFade ? "story-crossfade-in" : ""
              }`}
            >
              <StoryPanel
                group={currentGroup}
                story={currentStory}
                storyIdx={storyIndex}
                progress={progress}
                isActivePanel
                imageReady={imageReady}
                imageError={imageError}
                imgRef={imgRef}
                onImageLoad={handleActiveImageLoad}
                onImageError={() => {
                  setImageError(true);
                  setImageReady(false);
                }}
                isOwn={isOwn}
                isOnline={isOnline}
                menuOpen={menuOpen}
                menuRef={menuRef}
                onToggleMenu={(val) =>
                  setMenuOpen((prev) => (typeof val === "boolean" ? val : !prev))
                }
                onDeleteStory={onDeleteStory}
                onReportStory={onReportStory}
                onClose={onClose}
                onOpenInsights={handleOpenInsights}
                replyText={replyText}
                onReplyTextChange={(val) => {
                  setReplyText(val);
                  if (replyError) setReplyError("");
                }}
                onReplyFocus={() => setReplyFocused(true)}
                onReplyBlur={() => setReplyFocused(false)}
                onReplySubmit={handleReplySubmit}
                replySubmitting={replySubmitting}
                replyError={replyError}
                replyInputRef={replyInputRef}
                likePopKey={likePopKey}
                onHeartClick={handleHeartClick}
                keyboardOffset={keyboardOffset}
              />
            </div>
          </div>

          {showNextPanel ? (
            <div className="story-user-panel story-panel-next" aria-hidden="true">
              <StoryPanel
                group={nextGroup}
                story={nextStoryObj}
                storyIdx={nextTargetStoryIdx}
                progress={0}
                isActivePanel={false}
                imageReady
                imageError={false}
              />
            </div>
          ) : null}
        </div>

        {/* Big centered heart burst on double-tap */}
        {bigHeartKey > 0 ? (
          <div
            key={bigHeartKey}
            className="story-big-heart"
            aria-hidden="true"
          >
            <HeartIcon filled size={96} />
          </div>
        ) : null}

        {/* Subtle visual tap highlight on tapped side */}
        {tapFlash ? (
          <div
            key={tapFlash.key}
            className={`story-tap-flash ${tapFlash.side}`}
            aria-hidden="true"
          />
        ) : null}

        {/* Owner Insights Bottom Sheet: Viewers / Likes / Replies (fade-only inside viewer) */}
        {insightsOpen ? (
          <div
            className="comment-sheet-backdrop story-viewers-backdrop"
            onClick={() => setInsightsOpen(false)}
          >
            <section
              className="comment-sheet story-viewers-sheet"
              style={{ height: "62dvh" }}
              onClick={(e) => e.stopPropagation()}
              aria-label="Story insights"
            >
              <div className="comment-sheet-drag-zone">
                <header className="comment-sheet-header">
                  <h3 className="comment-sheet-title">Story Activity</h3>
                  <button
                    type="button"
                    className="sheet-close-btn"
                    onClick={() => setInsightsOpen(false)}
                    aria-label="Close activity"
                  >
                    ×
                  </button>
                </header>

                <div
                  className="segmented story-insights-tabs"
                  role="tablist"
                  aria-label="Story activity tabs"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={insightsTab === "viewers"}
                    className={`segmented-btn ${
                      insightsTab === "viewers" ? "active" : ""
                    }`}
                    onClick={() => handleInsightsTabChange("viewers")}
                  >
                    Viewers ({currentStory.viewersCount ?? viewers.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={insightsTab === "likes"}
                    className={`segmented-btn ${
                      insightsTab === "likes" ? "active" : ""
                    }`}
                    onClick={() => handleInsightsTabChange("likes")}
                  >
                    Likes ({currentStory.likeCount ?? likesList.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={insightsTab === "replies"}
                    className={`segmented-btn ${
                      insightsTab === "replies" ? "active" : ""
                    }`}
                    onClick={() => handleInsightsTabChange("replies")}
                  >
                    Replies ({currentStory.repliesCount ?? repliesList.length})
                  </button>
                </div>
              </div>

              <div className="comment-sheet-body">
                {insightsTab === "viewers" ? (
                  viewersLoading ? (
                    <div className="loading-panel">
                      <div className="spinner" aria-hidden="true" />
                    </div>
                  ) : viewersError ? (
                    <div className="sheet-status-wrap">
                      <p className="muted">{viewersError}</p>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginTop: "10px" }}
                        onClick={loadViewers}
                      >
                        Try again
                      </button>
                    </div>
                  ) : viewers.length === 0 ? (
                    <div className="sheet-empty-state">
                      <p className="muted">No views yet</p>
                    </div>
                  ) : (
                    <div className="story-viewers-list">
                      {viewers.map((viewer) => (
                        <div key={viewer.id} className="story-viewer-row">
                          <Avatar
                            name={viewer.name}
                            src={viewer.avatar}
                            size="sm"
                          />
                          <div className="story-viewer-row-meta">
                            <strong>{viewer.name}</strong>
                            <span className="muted">
                              {[viewer.course, viewer.year].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                          <span className="comment-time">
                            {formatRelativeTime(viewer.viewedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                ) : null}

                {insightsTab === "likes" ? (
                  likesLoading ? (
                    <div className="loading-panel">
                      <div className="spinner" aria-hidden="true" />
                    </div>
                  ) : likesError ? (
                    <div className="sheet-status-wrap">
                      <p className="muted">{likesError}</p>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginTop: "10px" }}
                        onClick={loadLikes}
                      >
                        Try again
                      </button>
                    </div>
                  ) : likesList.length === 0 ? (
                    <div className="sheet-empty-state">
                      <p className="muted">No likes yet</p>
                    </div>
                  ) : (
                    <div className="story-viewers-list">
                      {likesList.map((liker) => (
                        <div key={liker.id} className="story-viewer-row">
                          <Avatar
                            name={liker.name}
                            src={liker.avatar}
                            size="sm"
                          />
                          <div className="story-viewer-row-meta">
                            <strong>{liker.name}</strong>
                            <span className="muted">
                              {[liker.course, liker.year].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                          <span className="story-row-heart" aria-label="Liked">
                            <HeartIcon filled size={16} />
                          </span>
                          <span className="comment-time">
                            {formatRelativeTime(liker.likedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                ) : null}

                {insightsTab === "replies" ? (
                  repliesLoading ? (
                    <div className="loading-panel">
                      <div className="spinner" aria-hidden="true" />
                    </div>
                  ) : repliesError ? (
                    <div className="sheet-status-wrap">
                      <p className="muted">{repliesError}</p>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginTop: "10px" }}
                        onClick={loadReplies}
                      >
                        Try again
                      </button>
                    </div>
                  ) : repliesList.length === 0 ? (
                    <div className="sheet-empty-state">
                      <p className="muted">No replies yet</p>
                    </div>
                  ) : (
                    <div className="story-viewers-list">
                      {repliesList.map((reply) => (
                        <article key={reply.id} className="comment-item">
                          <div className="comment-header">
                            <div className="comment-author-btn" style={{ cursor: "default" }}>
                              <Avatar
                                name={reply.from?.name}
                                src={reply.from?.avatar}
                                size="sm"
                              />
                              <span className="comment-author-name">
                                {reply.from?.name || "Student"}
                              </span>
                            </div>
                            <div className="comment-meta-right">
                              <span className="comment-time">
                                {formatRelativeTime(reply.createdAt)}
                              </span>
                              <button
                                type="button"
                                className="comment-report-btn"
                                disabled={!isOnline}
                                onClick={() => onReportReply?.(reply)}
                              >
                                Report
                              </button>
                              <button
                                type="button"
                                className="comment-delete-btn"
                                disabled={!isOnline}
                                onClick={() => onDeleteReply?.(reply)}
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                          <p className="comment-text">{reply.text}</p>
                        </article>
                      ))}
                    </div>
                  )
                ) : null}
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}
