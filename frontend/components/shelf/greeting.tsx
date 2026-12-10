"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

function partOfDay(hour: number | null) {
  if (hour === null) return "Welcome back";
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

/** Time-of-day greeting, computed in the viewer's local time (server renders a neutral fallback). */
export function Greeting({ firstName }: { firstName?: string }) {
  const hour = useSyncExternalStore(
    subscribe,
    () => new Date().getHours(),
    () => null,
  );
  // Formatted on the client too, so the server's neutral render doesn't show a stale/wrong-timezone date.
  const today = useSyncExternalStore(
    subscribe,
    () => dateFormat.format(new Date()),
    () => null,
  );

  return (
    <>
      {today && <p className="text-sm font-medium text-muted-foreground">{today}</p>}
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {partOfDay(hour)}
        {firstName && (
          <>
            ,{" "}
            <span className="text-brand-accent">
              {firstName}
            </span>
          </>
        )}
      </h1>
    </>
  );
}
