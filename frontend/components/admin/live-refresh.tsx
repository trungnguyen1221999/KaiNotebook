"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const EVERY_MS = 10_000;

/** Reloads the Live View's numbers every 10 seconds while the tab is visible, and says so. */
export function LiveRefresh() {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      // A hidden tab has nobody to show it to.
      if (document.visibilityState === "visible") router.refresh();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);

  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className="relative flex size-2" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
      </span>
      Live · updates every 10 seconds
    </p>
  );
}
