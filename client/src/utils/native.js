import { App as CapApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { logDevError } from "./errors.js";

const APPLIED_OTA_BUNDLE_KEY = "campusnotes_applied_ota_bundle_id";

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

/**
 * Initializes Capgo live OTA updates exclusively inside native builds:
 * confirms JS startup with notifyAppReady() to prevent rollback and notifies UI once an OTA bundle applies.
 */
export function initializeNativeUpdater({ onAppUpdated } = {}) {
  if (!isNativeApp()) return () => {};

  let disposed = false;
  let listenerHandle = null;

  function maybeNotifyApplied(bundle) {
    if (disposed || !bundle?.id) return;

    try {
      if (bundle.id === "builtin") {
        localStorage.removeItem(APPLIED_OTA_BUNDLE_KEY);
        return;
      }
      if (localStorage.getItem(APPLIED_OTA_BUNDLE_KEY) !== bundle.id) {
        localStorage.setItem(APPLIED_OTA_BUNDLE_KEY, bundle.id);
        onAppUpdated?.();
      }
    } catch (err) {
      logDevError("Capgo applied bundle tracking", err);
    }
  }

  import("@capgo/capacitor-updater")
    .then(async ({ CapacitorUpdater }) => {
      if (disposed) return;

      try {
        const handle = await CapacitorUpdater.addListener(
          "updaterEvent",
          (event) => {
            if (disposed) return;
            if (event?.type === "set") {
              maybeNotifyApplied(event.data?.bundle);
            } else if (
              event?.type === "downloadFailed" ||
              event?.type === "updateFailed"
            ) {
              logDevError(`Capgo updater event (${event.type})`, event.data);
            }
          }
        );

        if (disposed) {
          handle?.remove?.().catch(() => {});
        } else {
          listenerHandle = handle;
        }
      } catch (err) {
        logDevError("Capgo updaterEvent listener", err);
      }

      try {
        const ready = await CapacitorUpdater.notifyAppReady();
        maybeNotifyApplied(ready?.bundle);
      } catch (err) {
        logDevError("Capgo notifyAppReady", err);
      }
    })
    .catch((err) => {
      logDevError("Load Capgo CapacitorUpdater", err);
    });

  return () => {
    disposed = true;
    listenerHandle?.remove?.().catch(() => {});
  };
}

/**
 * Applies native Android status bar indigo styling and hides splash screen.
 */
export async function configureNativeShell() {
  if (!isNativeApp()) return;

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
  } catch (err) {
    logDevError("StatusBar setOverlaysWebView", err);
  }

  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: "#4f46e5" });
  } catch (err) {
    logDevError("StatusBar styling", err);
  }

  try {
    await SplashScreen.hide();
  } catch (err) {
    logDevError("SplashScreen hide", err);
  }
}

/**
 * Registers the Android hardware back button listener; returns a cleanup function.
 */
export function registerAndroidBackHandler(handleBackPress) {
  if (!isNativeApp()) return () => {};

  let listenerHandle = null;
  let disposed = false;

  CapApp.addListener("backButton", (event) => {
    handleBackPress(Boolean(event?.canGoBack));
  })
    .then((handle) => {
      if (disposed) {
        handle?.remove?.();
      } else {
        listenerHandle = handle;
      }
    })
    .catch((err) => {
      logDevError("Android backButton listener", err);
    });

  return () => {
    disposed = true;
    listenerHandle?.remove?.().catch(() => {});
  };
}

export function exitNativeApp() {
  if (!isNativeApp()) return;
  CapApp.exitApp().catch((err) => {
    logDevError("CapApp exitApp", err);
  });
}

function sanitizeFileName(rawName, mimeType = "") {
  const cleaned = String(rawName || "campusnotes-file")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .trim();
  const safeBase = cleaned || "campusnotes-file";
  if (/\.[a-z0-9]{2,5}$/i.test(safeBase)) return safeBase;

  if (mimeType === "application/pdf") return `${safeBase}.pdf`;
  if (mimeType === "image/png") return `${safeBase}.png`;
  if (mimeType === "image/webp") return `${safeBase}.webp`;
  if (mimeType.startsWith("image/")) return `${safeBase}.jpg`;
  return safeBase;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const commaIndex = result.indexOf(",");
      if (commaIndex === -1) {
        reject(new Error("Could not encode file data."));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(reader.error || new Error("File read failed."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Opens an online URL natively (system browser / Custom Tabs) so PDFs and external files view reliably.
 */
export async function openUrlNatively(url) {
  if (!url) return;
  try {
    await Browser.open({ url });
  } catch (err) {
    logDevError("Browser open URL", err);
    const friendly = new Error(
      "We couldn't open this file right now. Please try again in a moment."
    );
    friendly.isFriendly = true;
    throw friendly;
  }
}

/**
 * Writes a Blob into native device storage and opens Android's viewer/share sheet.
 */
export async function saveAndOpenBlobNatively(
  blob,
  fileName,
  mimeType = "",
  { saveCopy = false, dialogTitle = "Open with" } = {}
) {
  const safeName = sanitizeFileName(fileName, mimeType || blob?.type || "");

  try {
    const base64Data = await blobToBase64(blob);

    if (saveCopy) {
      try {
        await Filesystem.writeFile({
          path: `CampusNotes/${safeName}`,
          data: base64Data,
          directory: Directory.Documents,
          recursive: true,
        });
      } catch (docErr) {
        logDevError("Filesystem Documents write", docErr);
      }
    }

    const cacheResult = await Filesystem.writeFile({
      path: `campusnotes-share/${Date.now()}-${safeName}`,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });

    try {
      await Share.share({
        title: safeName,
        files: [cacheResult.uri],
        dialogTitle,
      });
    } catch (shareErr) {
      if (!/cancel/i.test(String(shareErr?.message || ""))) {
        throw shareErr;
      }
    }
  } catch (err) {
    logDevError("Native file open/save", err);
    const friendly = new Error(
      "We couldn't open or save this file right now. Please try again."
    );
    friendly.isFriendly = true;
    throw friendly;
  }
}
