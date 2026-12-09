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

/** Time-of-day greeting, computed in the viewer's local time (server renders a neutral fallback). */
export function Greeting({ firstName }: { firstName?: string }) {
  const hour = useSyncExternalStore(
    subscribe,
    () => new Date().getHours(),
    () => null,
  );

  return (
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
  );
}
