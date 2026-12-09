"use client";

import { useSyncExternalStore } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<unknown> };

declare global {
  interface Window {
    /** Set by CAPTURE_INSTALL_PROMPT while the browser offers installation. */
    __installPrompt?: InstallPromptEvent | null;
  }
}

/** "prompt": the browser can install now. "ios": the user must use the Share menu. */
export type InstallMode = "prompt" | "ios" | null;

function subscribe(onChange: () => void) {
  window.addEventListener("installchange", onChange);
  return () => window.removeEventListener("installchange", onChange);
}

function getMode(): InstallMode {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return null;
  if (window.__installPrompt) return "prompt";
  // iPads report themselves as Macs, but Macs have no touch screen.
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return ios ? "ios" : null;
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribe, getMode, () => null);
}

/** Opens the browser's install dialog. Each event can only be used once. */
export async function promptInstall() {
  const event = window.__installPrompt;
  if (!event) return;
  window.__installPrompt = null;
  window.dispatchEvent(new Event("installchange"));
  await event.prompt();
}
