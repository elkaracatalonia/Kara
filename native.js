// Native integration layer.
// Every function here checks Capacitor.isNativePlatform() first and falls
// back to an ordinary web behavior (or a safe no-op) when Kara is running
// as a plain website — so `npm run dev` in a browser is unaffected, and
// nothing here throws if a native plugin isn't installed yet.

import { Capacitor } from "@capacitor/core";

const isNative = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

/* ------------------------------ App lifecycle ------------------------------ */
// Initializes the status bar and hides the splash screen once React has
// painted the first frame. Call once from the root component.
export async function initNativeChrome() {
  if (!isNative()) return;
  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: "#161C2E" });
  } catch {}
  try {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide();
  } catch {}
}

/* --------------------------------- Back nav --------------------------------- */
// Registers a hardware back-button handler. `handler()` should return true
// if it handled the back press (e.g. closed a modal, navigated up a tab),
// or false to let the app exit. Returns a cleanup function.
export function registerBackButton(handler) {
  if (!isNative()) return () => {};
  let listenerHandle = null;
  let cancelled = false;
  (async () => {
    try {
      const { App } = await import("@capacitor/app");
      const sub = await App.addListener("backButton", () => {
        const handled = handler();
        if (!handled) App.exitApp();
      });
      if (cancelled) sub.remove();
      else listenerHandle = sub;
    } catch {}
  })();
  return () => {
    cancelled = true;
    if (listenerHandle) listenerHandle.remove();
  };
}

/* -------------------------------- Connectivity -------------------------------- */
export function watchNetwork(onChange) {
  if (!isNative()) {
    if (typeof navigator === "undefined") return () => {};
    onChange(navigator.onLine);
    const on = () => onChange(true);
    const off = () => onChange(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }
  let cancelled = false;
  let sub = null;
  (async () => {
    try {
      const { Network } = await import("@capacitor/network");
      const status = await Network.getStatus();
      if (!cancelled) onChange(status.connected);
      const listener = await Network.addListener("networkStatusChange", (s) => onChange(s.connected));
      if (cancelled) listener.remove();
      else sub = listener;
    } catch {
      onChange(navigator.onLine);
    }
  })();
  return () => {
    cancelled = true;
    if (sub) sub.remove();
  };
}

/* ------------------------------ Local notifications ------------------------------ */
export async function scheduleEventNotification(event) {
  if (!isNative()) return { ok: false, reason: "not available on web" };
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== "granted") return { ok: false, reason: "permission denied" };
    const notifyDate = new Date(`${event.date}T09:00:00`);
    if (isNaN(notifyDate.getTime())) return { ok: false, reason: "invalid date" };
    await LocalNotifications.schedule({
      notifications: [
        {
          id: hashId(event.id),
          title: "Kara — Al'amari",
          body: event.title,
          schedule: { at: notifyDate, allowWhileIdle: true },
        },
      ],
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: "error" };
  }
}
export async function cancelEventNotification(eventId) {
  if (!isNative()) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: [{ id: hashId(eventId) }] });
  } catch {}
}
function hashId(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % 2147483647;
}

/* ----------------------------------- Share ----------------------------------- */
export async function shareText(title, text) {
  if (isNative()) {
    try {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title, text });
      return true;
    } catch {
      return false;
    }
  }
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title, text });
      return true;
    } catch {
      return false;
    }
  }
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return "copied";
    } catch {
      return false;
    }
  }
  return false;
}

/* ------------------------------------ Export ------------------------------------ */
export async function exportJSONFile(filename, dataObj) {
  const contents = JSON.stringify(dataObj, null, 2);
  if (isNative()) {
    try {
      const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
      await Filesystem.writeFile({ path: filename, data: contents, directory: Directory.Cache, encoding: Encoding.UTF8 });
      const uriResult = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
      const { Share } = await import("@capacitor/share");
      await Share.share({ title: filename, url: uriResult.uri });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }
  try {
    const blob = new Blob([contents], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
