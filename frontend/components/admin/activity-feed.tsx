import { MapPin, Sparkles, UserPlus } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LiveEvent, LiveEventKind } from "@/lib/admin/types";

const KIND: Record<LiveEventKind, { icon: typeof MapPin; className: string }> = {
  Visit: { icon: MapPin, className: "text-sky-600 dark:text-sky-400" },
  Signup: { icon: UserPlus, className: "text-emerald-600 dark:text-emerald-400" },
  Subscription: { icon: Sparkles, className: "text-amber-600 dark:text-amber-400" },
};

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** The newest things that happened, as they happen: a new visitor and where from, a sign-up, a new Pro subscriber. Never who. */
export function ActivityFeed({ events }: { events: LiveEvent[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Activity</CardTitle>
        <CardDescription>As it happens</CardDescription>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet. New visitors, sign-ups and subscribers show up here the moment they happen.</p>
        ) : (
          <ul className="divide-y text-sm" aria-live="polite">
            {events.map((e, i) => {
              const { icon: Icon, className } = KIND[e.kind];
              return (
                <li key={`${e.at}-${i}`} className="flex items-center justify-between gap-3 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon className={`size-4 shrink-0 ${className}`} aria-hidden />
                    <span className="truncate">{e.message}</span>
                  </span>
                  <time dateTime={e.at} className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {time.format(new Date(e.at))}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
