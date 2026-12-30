import { useCallback, useEffect, useRef, useState } from "react";
import { fetchStoryViewers, resolveFileUrl } from "../api/api.js";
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
const HORIZONTAL_SWIPE_LOCK_PX = 10;
const SWIPE_DISTANCE_RATIO = 0.25; // 25% of viewer width
const SWIPE_FLICK_VELOCITY = 0.45; // px/ms
const SWIPE_FLICK_MIN_PX = 28;
const SLIDE_MS = 300;
const CROSSFADE_MS = 150;
const TAP_FLASH_MS = 220;
const REDUCED_MOTION_FADE_MS = 150;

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

function StoryPanel({
  group,
  story,
  storyIdx,
  progress, // 0..1 for active story
  isActivePanel,
  imageReady,
  imageError,
  imgRef,
  onImageLoad,
  onImageError,
  isOwn,
  menuOpen,
  menuRef,
  onToggleMenu,
  onDeleteStory,
  onReportStory,
  onClose,
  onOpenViewers,
}) {
  if (!group || !story) return null;

  const mediaUrl = story.type === "image" ? resolveFileUrl(story.mediaUrl) : "";
  const tagText = formatStoryTag(story.tag);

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

      {/* Footer for owner's "Seen by N" */}
      {isActivePanel && isOwn ? (
        <footer
          className="story-viewer-footer"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="story-seen-btn"
            onClick={onOpenViewers}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span>Seen by {story.viewersCount ?? 0}</span>
          </button>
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
  onDeleteStory,
  onReportStory,
  onViewersSheetChange,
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
  const [slideState, setSlideState] = useState(null); // { kind: "user", dir: "next" | "prev" | "snap", targetGroupIdx, targetStoryIdx } | { kind: "fade" } | null
  const [crossfadePrev, setCrossfadePrev] = useState(null); // outgoing story during 150ms same-user crossfade
  const [incomingStoryFade, setIncomingStoryFade] = useState(false);
  const [reducedFadeOut, setReducedFadeOut] = useState(false);
  const [tapFlash, setTapFlash] = useState(null); // { side: "left" | "right", key: number } | null

  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersError, setViewersError] = useState("");

  const elapsedRef = useRef(0);
  const lastFrameRef = useRef(null);
  const rafRef = useRef(null);
  const holdTimerRef = useRef(null);
  const transitionTimerRef = useRef(null);
  const flashTimerRef = useRef(null);
  const pointerStateRef = useRef(null);
  const isTransitioningRef = useRef(false);
  const touchStartRef = useRef(null);
  const stageRef = useRef(null);
  const menuRef = useRef(null);
  const imgRef = useRef(null);
  const markedSeenIdsRef = useRef(new Set());
  const viewersReqRef = useRef(0);
  const flashSeqRef = useRef(0);

  const currentGroup = open ? groups[groupIndex] || null : null;
  const currentStory = currentGroup?.stories?.[storyIndex] || null;
  const isOwn = Boolean(
    currentUser?.id &&
      currentStory?.user?.id &&
      String(currentUser.id) === String(currentStory.user.id)
  );

  // Neighbor groups for dual-panel drag & boundary tap slides.
  const nextGroup = open && groupIndex + 1 < groups.length ? groups[groupIndex + 1] : null;
  const prevGroup = open && groupIndex > 0 ? groups[groupIndex - 1] : null;

  // Determine exact target story for neighbor panels depending on swipe vs boundary tap.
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

  // Expose overlay state so Android back closes viewers sheet / menu first, then viewer.
  useEffect(() => {
    onViewersSheetChange?.(viewersOpen || menuOpen, () => {
      if (viewersOpen) {
        setViewersOpen(false);
        return true;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return true;
      }
      return false;
    });
  }, [viewersOpen, menuOpen, onViewersSheetChange]);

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
    [clearTransitionTimers, finishUserSwitch, prefersReducedMotion]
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
    [clearTransitionTimers, currentGroup, currentStory, groupIndex, onNavigate, storyIndex]
  );

  const restartCurrentStory = useCallback(() => {
    elapsedRef.current = 0;
    lastFrameRef.current = null;
    setProgress(0);
  }, []);

  // Next story (tap right 65% or 5s auto-advance).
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
      // Right tap on last story of a user -> next user's FIRST story.
      startUserTransition(groupIndex + 1, 0, "next");
      return;
    }
    // Very last story of the last user -> close viewer.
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

  // Previous story (tap left 35%).
  const goPrev = useCallback(() => {
    if (isTransitioningRef.current) return;
    if (storyIndex > 0) {
      crossfadeToSameUserStory(storyIndex - 1);
      return;
    }
    if (groupIndex > 0) {
      // Left tap on first story of a user -> previous user's LAST story.
      const prevLen = groups[groupIndex - 1]?.stories?.length || 1;
      startUserTransition(groupIndex - 1, Math.max(0, prevLen - 1), "prev");
      return;
    }
    // Very first story + left tap -> restart (do NOT close).
    restartCurrentStory();
  }, [
    crossfadeToSameUserStory,
    groupIndex,
    groups,
    restartCurrentStory,
    startUserTransition,
    storyIndex,
  ]);

  // Swipe left = next user (starts at first story).
  const swipeNextUser = useCallback(() => {
    if (groupIndex + 1 < groups.length) {
      startUserTransition(groupIndex + 1, 0, "next");
    } else {
      snapBackToCurrent();
    }
  }, [groupIndex, groups.length, snapBackToCurrent, startUserTransition]);

  // Swipe right = previous user (lands on previous user's last story).
  const swipePrevUser = useCallback(() => {
    if (groupIndex > 0) {
      const prevLen = groups[groupIndex - 1]?.stories?.length || 1;
      startUserTransition(groupIndex - 1, Math.max(0, prevLen - 1), "prev");
    } else {
      snapBackToCurrent();
    }
  }, [groupIndex, groups, snapBackToCurrent, startUserTransition]);

  // Reset per-story playback and image state when active story changes.
  useEffect(() => {
    elapsedRef.current = 0;
    lastFrameRef.current = null;
    setProgress(0);
    setMenuOpen(false);
    setViewersOpen(false);
    setImageError(false);
    setImageReady(currentStory?.type !== "image");
  }, [currentStory?.id, currentStory?.type]);

  // Reset session state when viewer closes.
  useEffect(() => {
    if (!open) {
      markedSeenIdsRef.current.clear();
      clearTransitionTimers();
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      isTransitioningRef.current = false;
      pointerStateRef.current = null;
      setMenuOpen(false);
      setViewersOpen(false);
      setIsHolding(false);
      setDragX(0);
      setIsDragging(false);
      setSlideState(null);
      setCrossfadePrev(null);
      setIncomingStoryFade(false);
      setReducedFadeOut(false);
      setTapFlash(null);
    }
  }, [clearTransitionTimers, open]);

  // Mark text stories seen ONLY when actually displayed & settled (not mid-transition).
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

  // Preload next story (same user), next user's first story, and previous user's last story.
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

  // Lock background page scroll (html + body) while viewer is open & handle Escape / Arrow keys.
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
      if (event.key === "Escape") {
        if (viewersOpen) {
          setViewersOpen(false);
        } else if (menuOpen) {
          setMenuOpen(false);
        } else {
          onClose();
        }
      } else if (event.key === "ArrowRight" && !viewersOpen && !menuOpen) {
        triggerTapFlash("right");
        goNext();
      } else if (event.key === "ArrowLeft" && !viewersOpen && !menuOpen) {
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
  }, [open, modalOpenAbove, viewersOpen, menuOpen, onClose, goNext, goPrev, triggerTapFlash]);

  // Block browser horizontal back-swipe / pull-to-refresh inside viewer (allow viewers sheet scroll).
  useEffect(() => {
    if (!open) return undefined;
    const stageEl = stageRef.current;
    if (!stageEl) return undefined;

    function onTouchStart(event) {
      if (event.target.closest(".story-viewers-sheet")) return;
      const touch = event.touches?.[0];
      if (!touch) return;
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }

    function onTouchMove(event) {
      if (event.target.closest(".story-viewers-sheet")) return;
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

  const isPaused =
    !open ||
    !currentStory ||
    isHolding ||
    isDragging ||
    Boolean(slideState) ||
    Boolean(crossfadePrev) ||
    menuOpen ||
    viewersOpen ||
    modalOpenAbove ||
    (currentStory.type === "image" && !imageReady && !imageError);

  // Smooth 5-second progress bar animation via requestAnimationFrame.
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

  // Cleanup timers on unmount.
  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const loadViewers = useCallback(async () => {
    if (!currentStory?.id || !isOnline) return;
    const reqId = ++viewersReqRef.current;
    setViewersLoading(true);
    setViewersError("");
    try {
      const data = await fetchStoryViewers(currentStory.id);
      if (reqId !== viewersReqRef.current) return;
      setViewers(data.viewers || []);
    } catch (err) {
      if (reqId !== viewersReqRef.current) return;
      logDevError("Load story viewers", err);
      setViewersError(getFriendlyError(err));
    } finally {
      if (reqId === viewersReqRef.current) {
        setViewersLoading(false);
      }
    }
  }, [currentStory?.id, isOnline]);

  function handleOpenViewers() {
    setMenuOpen(false);
    setViewersOpen(true);
    loadViewers();
  }

  function handleStagePointerDown(event) {
    if (viewersOpen || modalOpenAbove || isTransitioningRef.current) return;
    // Ignore secondary touches during multi-touch.
    if (pointerStateRef.current) return;
    if (
      event.target.closest(
        "button, a, input, [role='menu'], .story-viewer-header, .story-viewer-footer, .story-menu-dropdown, .story-viewers-sheet"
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
        setIsHolding(true);
      }
    }, HOLD_THRESHOLD_MS);
  }

  function handleStagePointerMove(event) {
    const state = pointerStateRef.current;
    if (!state || state.id !== event.pointerId) return;

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;

    // Only recognize horizontal drags; zero vertical movement.
    if (
      !state.swipingX &&
      Math.abs(dx) > HORIZONTAL_SWIPE_LOCK_PX &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      state.swipingX = true;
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

    if (menuOpen) {
      setMenuOpen(false);
      return;
    }

    // Long hold must NEVER trigger a tap.
    if (wasHeld || absDx >= 14 || absDy >= 14 || isTransitioningRef.current) {
      return;
    }

    // Left 35% = previous story; Right 65% = next story.
    if (tapX < width * 0.35) {
      triggerTapFlash("left");
      goPrev();
    } else {
      triggerTapFlash("right");
      goNext();
    }
  }

  if (!open || !currentGroup || !currentStory) return null;

  // Dual-panel track transform (strictly translateX, zero layout changes).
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
        {/* Horizontal translateX track holding active + neighbor user panels */}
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
            {/* Outgoing story layer during 150ms same-user crossfade */}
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
                menuOpen={menuOpen}
                menuRef={menuRef}
                onToggleMenu={(val) =>
                  setMenuOpen((prev) => (typeof val === "boolean" ? val : !prev))
                }
                onDeleteStory={onDeleteStory}
                onReportStory={onReportStory}
                onClose={onClose}
                onOpenViewers={handleOpenViewers}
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

        {/* Subtle visual tap highlight on tapped side (left 35% / right 65%) */}
        {tapFlash ? (
          <div
            key={tapFlash.key}
            className={`story-tap-flash ${tapFlash.side}`}
            aria-hidden="true"
          />
        ) : null}

        {/* Viewers Bottom Sheet (owner only, fade-only inside viewer) */}
        {viewersOpen ? (
          <div
            className="comment-sheet-backdrop story-viewers-backdrop"
            onClick={() => setViewersOpen(false)}
          >
            <section
              className="comment-sheet story-viewers-sheet"
              style={{ height: "55dvh" }}
              onClick={(e) => e.stopPropagation()}
              aria-label="Story viewers"
            >
              <div className="comment-sheet-drag-zone">
                <div className="sheet-drag-handle" aria-hidden="true" />
                <header className="comment-sheet-header">
                  <h3 className="comment-sheet-title">
                    Seen by {viewersLoading ? currentStory.viewersCount ?? 0 : viewers.length}
                  </h3>
                  <button
                    type="button"
                    className="sheet-close-btn"
                    onClick={() => setViewersOpen(false)}
                    aria-label="Close viewers"
                  >
                    ×
                  </button>
                </header>
              </div>

              <div className="comment-sheet-body">
                {viewersLoading ? (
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
                )}
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}
