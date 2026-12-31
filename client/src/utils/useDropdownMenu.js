import { useCallback, useEffect, useLayoutEffect, useState } from "react";

const MENU_GAP = 4;
const EDGE_PAD = 8;
const MAX_MENU_HEIGHT = 240;
const ESTIMATED_ROW_HEIGHT = 44;

function getViewportBounds() {
  const vv = window.visualViewport;
  if (vv) {
    return {
      left: vv.offsetLeft,
      top: vv.offsetTop,
      width: vv.width,
      height: vv.height,
    };
  }
  return {
    left: 0,
    top: 0,
    width: document.documentElement.clientWidth || window.innerWidth,
    height: window.innerHeight,
  };
}

function getEffectiveBottom(vpTop, vpBottom, anchorEl, anchorRect) {
  let effectiveBottom = vpBottom - EDGE_PAD;
  const bottomNav = document.querySelector(".bottom-nav");
  if (
    bottomNav &&
    !bottomNav.contains(anchorEl) &&
    anchorRect.bottom <= vpBottom
  ) {
    const navRect = bottomNav.getBoundingClientRect();
    if (
      navRect.height > 0 &&
      navRect.top > vpTop &&
      navRect.top < vpBottom &&
      anchorRect.top < navRect.top
    ) {
      effectiveBottom = Math.min(effectiveBottom, navRect.top - MENU_GAP);
    }
  }
  return effectiveBottom;
}

export function useDropdownMenu({
  open,
  onClose,
  anchorRef,
  menuRef,
  optionCount = 0,
  controlId,
  active = true,
}) {
  const [layout, setLayout] = useState(null);

  const updatePosition = useCallback(() => {
    const anchorEl = anchorRef.current;
    if (!anchorEl) return;

    const anchorRect = anchorEl.getBoundingClientRect();
    if (anchorRect.width === 0 && anchorRect.height === 0) {
      onClose();
      return;
    }

    const vp = getViewportBounds();
    const vpBottom = vp.top + vp.height;
    const vpRight = vp.left + vp.width;

    if (anchorRect.bottom < vp.top || anchorRect.top > vpBottom) {
      onClose();
      return;
    }

    const effectiveBottom = getEffectiveBottom(
      vp.top,
      vpBottom,
      anchorEl,
      anchorRect
    );

    const spaceBelow = Math.max(0, effectiveBottom - anchorRect.bottom - MENU_GAP);
    const spaceAbove = Math.max(0, anchorRect.top - (vp.top + EDGE_PAD) - MENU_GAP);

    const menuEl = menuRef.current;
    const measuredHeight = menuEl ? menuEl.scrollHeight + 2 : 0;
    const estimatedHeight = Math.max(
      ESTIMATED_ROW_HEIGHT + 8,
      optionCount * ESTIMATED_ROW_HEIGHT + 10
    );
    const desiredHeight = Math.min(
      MAX_MENU_HEIGHT,
      measuredHeight || estimatedHeight
    );

    const shouldOpenUp = spaceBelow < desiredHeight && spaceAbove > spaceBelow;
    const placement = shouldOpenUp ? "top" : "bottom";
    const availableSpace = shouldOpenUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(
      ESTIMATED_ROW_HEIGHT,
      Math.min(MAX_MENU_HEIGHT, availableSpace || MAX_MENU_HEIGHT)
    );

    const maxAllowedWidth = Math.max(120, vp.width - EDGE_PAD * 2);
    const width = Math.min(anchorRect.width, maxAllowedWidth);
    const left = Math.min(
      Math.max(anchorRect.left, vp.left + EDGE_PAD),
      vpRight - EDGE_PAD - width
    );

    const renderedHeight = Math.min(desiredHeight, maxHeight);
    const rawTop = shouldOpenUp
      ? anchorRect.top - MENU_GAP - renderedHeight
      : anchorRect.bottom + MENU_GAP;
    const top = Math.min(
      Math.max(vp.top + EDGE_PAD, rawTop),
      Math.max(vp.top + EDGE_PAD, vpBottom - EDGE_PAD - renderedHeight)
    );

    setLayout({
      placement,
      style: {
        position: "fixed",
        top: `${Math.round(top)}px`,
        left: `${Math.round(left)}px`,
        width: `${Math.round(width)}px`,
        maxHeight: `${Math.round(maxHeight)}px`,
      },
    });
  }, [anchorRef, menuRef, optionCount, onClose]);

  useEffect(() => {
    if (!active && open) {
      onClose();
    }
  }, [active, open, onClose]);

  useLayoutEffect(() => {
    if (!open) {
      setLayout(null);
      return;
    }
    updatePosition();
  }, [open, optionCount, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;

    const startScrollX = window.scrollX;
    const startScrollY = window.scrollY;

    function handleOutsidePointer(event) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (anchorRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      if (controlId && target instanceof Element) {
        const label = target.closest("label");
        if (label && label.htmlFor === controlId) return;
      }
      onClose();
    }

    function handlePageScroll(event) {
      const target = event.target;
      if (
        menuRef.current &&
        target instanceof Node &&
        (target === menuRef.current || menuRef.current.contains(target))
      ) {
        return;
      }
      if (
        target === document ||
        target === document.documentElement ||
        target === document.body
      ) {
        if (
          Math.abs(window.scrollX - startScrollX) < 1 &&
          Math.abs(window.scrollY - startScrollY) < 1
        ) {
          return;
        }
      }
      onClose();
    }

    function handleResize() {
      updatePosition();
    }

    document.addEventListener("pointerdown", handleOutsidePointer, true);
    window.addEventListener("scroll", handlePageScroll, true);
    window.addEventListener("resize", handleResize);
    window.visualViewport?.addEventListener("resize", handleResize);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer, true);
      window.removeEventListener("scroll", handlePageScroll, true);
      window.removeEventListener("resize", handleResize);
      window.visualViewport?.removeEventListener("resize", handleResize);
    };
  }, [open, anchorRef, menuRef, controlId, onClose, updatePosition]);

  return { layout, updatePosition };
}
