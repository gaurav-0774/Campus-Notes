import { Capacitor } from "@capacitor/core";
import { useRegisterSW } from "virtual:pwa-register/react";
import { logDevError } from "../utils/errors.js";

function WebPwaPrompts({ showInstallBanner, onInstallClick, onDismissInstall }) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      logDevError("Service worker registration", error);
    },
  });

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

      {showInstallBanner ? (
        <div
          className="install-bottom-card"
          role="region"
          aria-label="Install app"
        >
          <div className="install-bottom-copy">
            <strong>Install CampusNotes</strong>
            <span className="muted">Quick access and offline notes from your home screen.</span>
          </div>
          <div className="pwa-banner-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onInstallClick}
            >
              Install app
            </button>
            <button
              type="button"
              className="toast-close"
              onClick={onDismissInstall}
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
 * Skips web service worker registration and install banners inside Capacitor native containers.
 */
export default function PwaPrompts(props) {
  if (Capacitor.isNativePlatform()) {
    return null;
  }
  return <WebPwaPrompts {...props} />;
}
