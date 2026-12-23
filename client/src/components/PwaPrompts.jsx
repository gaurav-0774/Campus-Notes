import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { logDevError } from "../utils/errors.js";

function WebPwaPrompts() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true
      : false
  );
  const [installDismissed, setInstallDismissed] = useState(false);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      logDevError("Service worker registration", error);
    },
  });

  useEffect(() => {
    function handleBeforeInstallPrompt(event) {
      event.preventDefault();
      setDeferredPrompt(event);
      setInstallDismissed(false);
    }

    function handleAppInstalled() {
      setDeferredPrompt(null);
      setIsInstalled(true);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  }

  return (
    <>
      {needRefresh ? (
        <div className="pwa-banner update-banner" role="status">
          <span>New version available - Refresh</span>
          <div className="pwa-banner-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => updateServiceWorker(true)}
            >
              Refresh
            </button>
            <button
              type="button"
              className="toast-close"
              onClick={() => setNeedRefresh(false)}
              aria-label="Dismiss update prompt"
            >
              ×
            </button>
          </div>
        </div>
      ) : null}

      {deferredPrompt && !isInstalled && !installDismissed ? (
        <div className="pwa-banner install-banner" role="region" aria-label="Install app">
          <div className="install-banner-copy">
            <strong>Install CampusNotes</strong>
            <span className="muted">Access saved notes offline from your home screen.</span>
          </div>
          <div className="pwa-banner-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleInstallClick}
            >
              Install app
            </button>
            <button
              type="button"
              className="toast-close"
              onClick={() => setInstallDismissed(true)}
              aria-label="Dismiss install prompt"
            >
              ×
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * Skips web service worker registration inside Capacitor native containers.
 */
export default function PwaPrompts() {
  if (Capacitor.isNativePlatform()) {
    return null;
  }
  return <WebPwaPrompts />;
}
