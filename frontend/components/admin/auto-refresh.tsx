"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Switch } from "@/components/ui/switch";

const EVERY_MS = 30_000;

/** Reloads the page's numbers every 30 seconds while on. The choice is kept in the address (`?refresh=1`), so it survives a reload. */
export function AutoRefresh({ on }: { on: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => {
      // A hidden tab has nobody to show it to.
      if (document.visibilityState === "visible") router.refresh();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [on, router]);

  const toggle = (next: boolean) => {
    const query = new URLSearchParams(params);
    if (next) query.set("refresh", "1");
    else query.delete("refresh");
    router.replace(`${pathname}${query.size ? `?${query}` : ""}`);
  };

  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <Switch checked={on} onCheckedChange={toggle} aria-label="Auto-refresh every 30 seconds" />
      Auto-refresh
    </label>
  );
}
