import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useState } from "react";

const VISIT_COUNT_KEY = "campusnotes_visit_count";
const INSTALL_DISMISSED_AT_KEY = "campusnotes_install_dismissed_at";
const DISMISS_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

let visitRecordedThisLoad = false;

function readStorageNumber(key, fallback = 0) {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeStorageValue(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
}

function isRunningStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    window.navigator?.standalone === true
  );
}

/**
 * Tracks web install availability, standalone status, visit count (>= 2),
 * and 30-day dismissal persistence safely in localStorage.
 */
export function usePwaInstall() {
  const isNative = Capacitor.isNativePlatform();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => isRunningStandalone());
  const [visitCount, setVisitCount] = useState(() =>
    isNative ? 0 : readStorageNumber(VISIT_COUNT_KEY, 0)
  );
  const [dismissedWithin30Days, setDismissedWithin30Days] = useState(() => {
    if (isNative || typeof window === "undefined") return false;
    const dismissedAt = readStorageNumber(INSTALL_DISMISSED_AT_KEY, 0);
    return dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_DURATION_MS;
  });

  useEffect(() => {
    if (isNative || typeof window === "undefined") return undefined;

    if (!visitRecordedThisLoad) {
      visitRecordedThisLoad = true;
      const nextCount = readStorageNumber(VISIT_COUNT_KEY, 0) + 1;
      writeStorageValue(VISIT_COUNT_KEY, nextCount);
      setVisitCount(nextCount);
    }

    const mediaQuery = window.matchMedia?.("(display-mode: standalone)");
    function handleDisplayModeChange(event) {
      if (event.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    }
    mediaQuery?.addEventListener?.("change", handleDisplayModeChange);

    function handleBeforeInstallPrompt(event) {
      event.preventDefault();
      setDeferredPrompt(event);
    }

    function handleAppInstalled() {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      mediaQuery?.removeEventListener?.("change", handleDisplayModeChange);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [isNative]);

  const dismissInstallBanner = useCallback(() => {
    writeStorageValue(INSTALL_DISMISSED_AT_KEY, Date.now());
    setDismissedWithin30Days(true);
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isNative || isInstalled) return "installed";
    if (!deferredPrompt) return "unavailable";

    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === "accepted") {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return "accepted";
      }
      return "dismissed";
    } catch {
      return "unavailable";
    }
  }, [deferredPrompt, isInstalled, isNative]);

  const showInstallBanner =
    !isNative &&
    !isInstalled &&
    Boolean(deferredPrompt) &&
    visitCount >= 2 &&
    !dismissedWithin30Days;

  const canShowProfileInstall = !isNative && !isInstalled;

  return {
    isNative,
    isInstalled,
    hasInstallPrompt: Boolean(deferredPrompt),
    showInstallBanner,
    canShowProfileInstall,
    dismissInstallBanner,
    triggerInstall,
  };
}
