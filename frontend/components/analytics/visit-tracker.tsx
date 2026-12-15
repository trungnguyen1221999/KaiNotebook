"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { backendUrl } from "@/lib/auth/constants";

const HEARTBEAT_MS = 30_000;

function send(body: { path: string; referrer?: string; heartbeat: boolean }) {
  // keepalive lets the request finish while the page is being left; failures don't matter to the visitor.
  fetch(backendUrl("/api/track"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

/**
 * Reports page views and a heartbeat to the backend, which counts visitors anonymously (no cookie; the backend makes a daily-changing
 * hash from the address and browser and keeps only a place, never the address). Sends nothing when the browser asks not to be tracked
 * or when no backend address is set. The backend ignores the admin area.
 */
export function VisitTracker() {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_API_URL || navigator.doNotTrack === "1") return;
    // Strict mode runs effects twice in development; one page view per page is enough.
    if (lastPath.current === pathname) return;
    const first = lastPath.current === null;
    lastPath.current = pathname;
    // Where the visitor came from is only worth sending for the first page of the visit.
    send({ path: pathname, referrer: first ? document.referrer : undefined, heartbeat: false });
  }, [pathname]);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_API_URL || navigator.doNotTrack === "1") return;
    const timer = setInterval(() => {
      // A hidden tab isn't someone looking at the site.
      if (document.visibilityState === "visible") send({ path: window.location.pathname, heartbeat: true });
    }, HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, []);

  return null;
}
