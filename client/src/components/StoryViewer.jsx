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

const HOLD_THRESHOLD_MS = 160;
const HORIZONTAL_SWIPE_LOCK_PX = 12;
const SWIPE_USER_THRESHOLD_PX = 70;
const SLIDE_ANIMATION_MS = 220;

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
  const [progress, setProgress] = useState(0); // 0..1
  const [isHolding, setIsHolding] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState(false);

  // Horizontal user-switch gesture & slide transition state (no vertical gestures).
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [transitionAnim, setTransitionAnim] = useState(null); // { dir: "left" | "right", phase: "out" | "in" } | null

  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersError, setViewersError] = useState("");

  const elapsedRef = useRef(0);
  const lastFrameRef = useRef(null);
  const rafRef = useRef(null);
  const holdTimerRef = useRef(null);
  const slideTimerRef = useRef(null);
  const pointerStateRef = useRef(null);
  const touchStartRef = useRef(null);
  const stageRef = useRef(null);
  const menuRef = useRef(null);
  const imgRef = useRef(null);
  const markedSeenIdsRef = useRef(new Set());
  const viewersReqRef = useRef(0);

  const currentGroup = open ? groups[groupIndex] || null : null;
  const currentStory = currentGroup?.stories?.[storyIndex] || null;
  const isOwn = Boolean(
    currentUser?.id &&
      currentStory?.user?.id &&
      String(currentUser.id) === String(currentStory.user.id)
  );

  // Inform parent so Android back button can close the viewers sheet or menu first.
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

  const animateToGroup = useCallback(
    (targetGroupIdx, targetStoryIdx, direction) => {
      if (slideTimerRef.current) {
        clearTimeout(slideTimerRef.current);
        slideTimerRef.current = null;
      }
      setDragX(0);
      setIsDragging(false);
      setTransitionAnim({ dir: direction, phase: "out" });

      slideTimerRef.current = setTimeout(() => {
        onNavigate(targetGroupIdx, targetStoryIdx);
        setTransitionAnim({ dir: direction, phase: "in" });
        slideTimerRef.current = setTimeout(() => {
          setTransitionAnim(null);
          slideTimerRef.current = null;
        }, SLIDE_ANIMATION_MS);
      }, SLIDE_ANIMATION_MS);
    },
    [onNavigate]
  );

  const goNextUser = useCallback(() => {
    if (transitionAnim) return;
    if (groupIndex + 1 < groups.length) {
      const nextGroup = groups[groupIndex + 1];
      const firstUnseenIdx = nextGroup?.stories?.findIndex((s) => !s.seen) ?? -1;
      animateToGroup(groupIndex + 1, firstUnseenIdx >= 0 ? firstUnseenIdx : 0, "left");
    } else {
      setDragX(0);
      setIsDragging(false);
    }
  }, [animateToGroup, groupIndex, groups, transitionAnim]);

  const goPrevUser = useCallback(() => {
    if (transitionAnim) return;
    if (groupIndex > 0) {
      const prevGroup = groups[groupIndex - 1];
      const firstUnseenIdx = prevGroup?.stories?.findIndex((s) => !s.seen) ?? -1;
      animateToGroup(groupIndex - 1, firstUnseenIdx >= 0 ? firstUnseenIdx : 0, "right");
    } else {
      setDragX(0);
      setIsDragging(false);
    }
  }, [animateToGroup, groupIndex, groups, transitionAnim]);

  const goNext = useCallback(() => {
    if (transitionAnim) return;
    if (!currentGroup) {
      onClose();
      return;
    }
    if (storyIndex + 1 < currentGroup.stories.length) {
      onNavigate(groupIndex, storyIndex + 1);
      return;
    }
    if (groupIndex + 1 < groups.length) {
      const nextGroup = groups[groupIndex + 1];
      const firstUnseenIdx = nextGroup?.stories?.findIndex((s) => !s.seen) ?? -1;
      animateToGroup(groupIndex + 1, firstUnseenIdx >= 0 ? firstUnseenIdx : 0, "left");
      return;
    }
    onClose();
  }, [animateToGroup, currentGroup, groupIndex, groups, onClose, onNavigate, storyIndex, transitionAnim]);

  const goPrev = useCallback(() => {
    if (transitionAnim) return;
    if (storyIndex > 0) {
      onNavigate(groupIndex, storyIndex - 1);
      return;
    }
    if (groupIndex > 0) {
      const prevGroup = groups[groupIndex - 1];
      const lastIdx = Math.max(0, (prevGroup?.stories?.length || 1) - 1);
      animateToGroup(groupIndex - 1, lastIdx, "right");
      return;
    }
    elapsedRef.current = 0;
    setProgress(0);
  }, [animateToGroup, groupIndex, groups, onNavigate, storyIndex, transitionAnim]);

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
      setMenuOpen(false);
      setViewersOpen(false);
      setIsHolding(false);
      setDragX(0);
      setIsDragging(false);
      setTransitionAnim(null);
      if (slideTimerRef.current) {
        clearTimeout(slideTimerRef.current);
        slideTimerRef.current = null;
      }
    }
  }, [open]);

  // Mark text stories seen immediately when displayed.
  useEffect(() => {
    if (!open || !currentStory || currentStory.type !== "text") return;
    if (markedSeenIdsRef.current.has(currentStory.id)) return;
    markedSeenIdsRef.current.add(currentStory.id);
    onStoryDisplayed?.(currentStory);
  }, [open, currentStory, onStoryDisplayed]);

  // Handle preloaded/instant-cached images where complete is already true on mount.
  useEffect(() => {
    if (!open || !currentStory || currentStory.type !== "image") return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImageReady(true);
      if (!markedSeenIdsRef.current.has(currentStory.id)) {
        markedSeenIdsRef.current.add(currentStory.id);
        onStoryDisplayed?.(currentStory);
      }
    }
  }, [open, currentStory, onStoryDisplayed]);

  // Preload the next story image (same user or first image of next user).
  useEffect(() => {
    if (!open || !currentGroup) return;
    let nextStory = null;
    if (storyIndex + 1 < currentGroup.stories.length) {
      nextStory = currentGroup.stories[storyIndex + 1];
    } else if (groupIndex + 1 < groups.length) {
      nextStory = groups[groupIndex + 1]?.stories?.[0] || null;
    }
    if (nextStory?.type === "image" && nextStory.mediaUrl) {
      const preload = new Image();
      preload.src = resolveFileUrl(nextStory.mediaUrl);
    }
  }, [open, currentGroup, groupIndex, groups, storyIndex]);

  // Lock background page scroll (html + body) while viewer is open & handle Escape/Arrow keys.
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
        goNext();
      } else if (event.key === "ArrowLeft" && !viewersOpen && !menuOpen) {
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
  }, [open, modalOpenAbove, viewersOpen, menuOpen, onClose, goNext, goPrev]);

  // Prevent browser horizontal back-swipe / pull-to-refresh on the story stage.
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
      if (dx > 6 || dy > 6) {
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
    Boolean(transitionAnim) ||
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
      if (slideTimerRef.current) clearTimeout(slideTimerRef.current);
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
    if (viewersOpen || modalOpenAbove || transitionAnim) return;
    if (event.target.closest("button, .story-menu-dropdown, .story-viewers-sheet")) {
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
      // Ignore synthetic pointer events without active capture support.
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

    // Only recognize horizontal swipes; ignore vertical drags completely.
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

    if (state.swipingX) {
      const atStartEdge = groupIndex === 0 && dx > 0;
      const atEndEdge = groupIndex + 1 >= groups.length && dx < 0;
      const nextDragX = atStartEdge || atEndEdge ? dx * 0.25 : dx;
      state.dragX = nextDragX;
      setDragX(nextDragX);
    }
  }

  function handleStagePointerEnd(event) {
    const state = pointerStateRef.current;
    if (!state || state.id !== event.pointerId) return;

    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const wasSwipingX = state.swipingX;
    const rawDx = event.clientX - state.startX;
    const wasHeld = state.held || Date.now() - state.startTime >= HOLD_THRESHOLD_MS;
    const absDx = Math.abs(rawDx);
    const absDy = Math.abs(event.clientY - state.startY);
    const rect = event.currentTarget.getBoundingClientRect();
    const tapX = event.clientX - rect.left;

    pointerStateRef.current = null;
    setIsHolding(false);
    setIsDragging(false);

    if (wasSwipingX) {
      if (rawDx <= -SWIPE_USER_THRESHOLD_PX && groupIndex + 1 < groups.length) {
        goNextUser();
      } else if (rawDx >= SWIPE_USER_THRESHOLD_PX && groupIndex > 0) {
        goPrevUser();
      } else {
        setDragX(0);
      }
      return;
    }

    setDragX(0);

    if (menuOpen) {
      setMenuOpen(false);
      return;
    }

    if (!wasHeld && absDx < 16 && absDy < 16) {
      if (tapX < rect.width * 0.35) {
        goPrev();
      } else {
        goNext();
      }
    }
  }

  if (!open || !currentGroup || !currentStory) return null;

  const mediaUrl =
    currentStory.type === "image" ? resolveFileUrl(currentStory.mediaUrl) : "";
  const tagText = formatStoryTag(currentStory.tag);

  let stageClassName = "story-viewer-stage";
  if (transitionAnim?.phase === "in") {
    stageClassName +=
      transitionAnim.dir === "left"
        ? " story-slide-in-from-right"
        : " story-slide-in-from-left";
  }

  let stageInlineStyle;
  if (transitionAnim?.phase === "out") {
    const outX = transitionAnim.dir === "left" ? "-100%" : "100%";
    stageInlineStyle = {
      transform: `translateX(${outX})`,
      transition: `transform ${SLIDE_ANIMATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
    };
  } else if (isDragging || dragX !== 0) {
    stageInlineStyle = {
      transform: `translateX(${dragX}px)`,
      transition: isDragging
        ? "none"
        : "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)",
    };
  }

  return (
    <div
      className="story-viewer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${currentGroup.user?.name}'s story`}
    >
      <div
        ref={stageRef}
        className={stageClassName}
        style={stageInlineStyle}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
      >
        {/* Top progress bars & header */}
        <div className="story-viewer-top">
          <div className="story-progress-row" aria-label="Story progress">
            {currentGroup.stories.map((item, idx) => {
              const fillWidth =
                idx < storyIndex
                  ? 100
                  : idx === storyIndex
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

          <header className="story-viewer-header">
            <div className="story-viewer-author">
              <Avatar
                name={currentGroup.user?.name}
                src={currentGroup.user?.avatar}
                size="sm"
              />
              <div className="story-viewer-author-meta">
                <span className="story-viewer-name">
                  {currentGroup.user?.name}
                </span>
                <span className="story-viewer-time">
                  {formatStoryTimeShort(currentStory.createdAt)}
                </span>
              </div>
            </div>

            <div className="story-viewer-actions">
              <div className="menu-wrapper" ref={menuRef}>
                <button
                  type="button"
                  className="story-icon-btn"
                  aria-label="Story options"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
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
                          setMenuOpen(false);
                          onDeleteStory?.(currentStory);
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
                          setMenuOpen(false);
                          onReportStory?.(currentStory);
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
          </header>
        </div>

        {/* Main story content */}
        <div
          className="story-viewer-content"
          style={
            currentStory.type === "text"
              ? { background: getStoryGradientCss(currentStory.bg) }
              : undefined
          }
        >
          {currentStory.type === "image" ? (
            <>
              {!imageReady && !imageError ? (
                <div className="story-media-loading" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                </div>
              ) : null}
              {imageError ? (
                <div className="story-media-error">
                  <p>Couldn&apos;t load this story image.</p>
                </div>
              ) : (
                <img
                  ref={imgRef}
                  key={currentStory.id}
                  src={mediaUrl}
                  alt={currentStory.caption || `${currentGroup.user?.name}'s story`}
                  className={`story-viewer-image ${imageReady ? "visible" : ""}`}
                  draggable={false}
                  onLoad={() => {
                    setImageReady(true);
                    if (!markedSeenIdsRef.current.has(currentStory.id)) {
                      markedSeenIdsRef.current.add(currentStory.id);
                      onStoryDisplayed?.(currentStory);
                    }
                  }}
                  onError={() => {
                    setImageError(true);
                    setImageReady(false);
                  }}
                />
              )}
            </>
          ) : (
            <div className="story-viewer-text-wrap">
              <p className="story-viewer-text">{currentStory.text}</p>
            </div>
          )}

          {/* Tag & caption overlay */}
          {tagText || currentStory.caption ? (
            <div className="story-viewer-overlay">
              {tagText ? <span className="story-tag-chip">{tagText}</span> : null}
              {currentStory.caption ? (
                <p className="story-viewer-caption">{currentStory.caption}</p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Footer for owner's "Seen by N" */}
        {isOwn ? (
          <footer className="story-viewer-footer">
            <button
              type="button"
              className="story-seen-btn"
              onClick={handleOpenViewers}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>Seen by {currentStory.viewersCount ?? 0}</span>
            </button>
          </footer>
        ) : null}

        {/* Viewers Bottom Sheet (owner only) */}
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
