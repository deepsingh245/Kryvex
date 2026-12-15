"use client";

import { useEffect } from "react";

/**
 * Registers the app-shell service worker (public/sw.js) on every route, so
 * the installed PWA gets it no matter where the user first lands. Skipped in
 * development, where cached build assets would mask hot reloads.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
