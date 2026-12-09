"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";

/** Registers the service worker and matches the app window's title bar to the theme. */
export function PwaSetup() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((error) => {
      console.error("Service worker registration failed", error);
    });
  }, []);

  useEffect(() => {
    if (!resolvedTheme) return;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.append(meta);
    }
    meta.content = resolvedTheme === "dark" ? "#0a0a0a" : "#ffffff";
  }, [resolvedTheme]);

  return null;
}
