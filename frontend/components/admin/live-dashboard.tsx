"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, MapPin, MousePointerClick, UserPlus, Users } from "lucide-react";

import { ActivityFeed } from "@/components/admin/activity-feed";
import { BehaviorCard } from "@/components/admin/behavior-card";
import { LiveMap } from "@/components/admin/live-map";
import { PageviewsChart } from "@/components/admin/pageviews-chart";
import { RealtimeStatus } from "@/components/admin/realtime-status";
import { StatCard } from "@/components/admin/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { formatCount, formatDateTime } from "@/lib/admin/format";
import type { LiveEvent, LiveView } from "@/lib/admin/types";
import { useHub } from "@/lib/realtime/use-hub";

const FEED_LINES = 20;
const FALLBACK_MS = 10_000;

/**
 * The Live View. The numbers come over a SignalR connection: the backend sends them the moment a visit is counted (and at least every
 * 10 seconds), so nothing is asked for. `initial` is what the server rendered. If the connection is down the page asks the server again
 * every 10 seconds instead, so it never freezes.
 */
export function LiveDashboard({ initial }: { initial: LiveView }) {
  const router = useRouter();
  const [live, setLive] = useState(initial);
  const [events, setEvents] = useState<LiveEvent[]>([]);

  // A refresh by the fallback brings a new `initial`; take it in while rendering (the usual way to follow a changed prop).
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    setLive(initial);
  }

  const status = useHub("/hubs/live", {
    live: (snapshot: LiveView) => setLive(snapshot),
    history: (lines: LiveEvent[]) => setEvents(lines.slice(0, FEED_LINES)),
    activity: (line: LiveEvent) => {
      setEvents((current) => [line, ...current].slice(0, FEED_LINES));
      // Money and sign-ups are worth a nudge; a new visitor is not.
      if (line.kind === "Subscription") toast.add({ title: line.message, type: "success" });
      else if (line.kind === "Signup") toast.add({ title: line.message });
    },
  });

  useEffect(() => {
    if (status === "live" || status === "connecting") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, FALLBACK_MS);
    return () => clearInterval(timer);
  }, [status, router]);

  const plotted = live.locations.filter((l) => l.latitude !== null && l.longitude !== null);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Live View</h2>
          <p className="text-sm text-muted-foreground">{formatDateTime(live.at)}</p>
        </div>
        <RealtimeStatus status={status} />
      </div>

      <section aria-label="Today" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Visitors right now" value={formatCount(live.visitorsNow)} icon={Users} hint="Seen in the last 5 minutes" />
        <StatCard label="Visits today" value={formatCount(live.sessionsToday)} icon={MousePointerClick} hint="UTC day" />
        <StatCard label="Page views today" value={formatCount(live.pageViewsToday)} icon={Eye} />
        <StatCard label="Sign-ups today" value={formatCount(live.signupsToday)} icon={UserPlus} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Where visitors are</CardTitle>
          <CardDescription>Last 10 minutes</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!live.geoConfigured && (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              Places are off: set <code className="font-mono">Analytics:IpInfoToken</code> to see where visitors are. Visits are still counted.
            </p>
          )}
          <LiveMap locations={live.locations} />
          {live.geoConfigured && live.locations.length === 0 && <p className="text-sm text-muted-foreground">No visitor with a known place in the last 10 minutes.</p>}
          {live.locations.length > 0 && plotted.length < live.locations.length && (
            <p className="text-xs text-muted-foreground">Some places are known by country only and are not on the map; they are in the list below.</p>
          )}
        </CardContent>
      </Card>

      <ActivityFeed events={events} />

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Page views</CardTitle>
            <CardDescription>Per minute, last 30 minutes</CardDescription>
          </CardHeader>
          <CardContent>
            <PageviewsChart minutes={live.pageViewsPerMinute} />
          </CardContent>
        </Card>
        <div className="lg:col-span-2">
          <BehaviorCard behavior={live.behavior} />
        </div>
      </div>

      {live.locations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Places</CardTitle>
            <CardDescription>Visitors by place, last 10 minutes</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {live.locations.map((l) => (
                <li key={`${l.countryCode}-${l.city}`} className="flex items-center justify-between gap-3 py-2">
                  <span className="flex items-center gap-2">
                    <MapPin className="size-4 text-muted-foreground" aria-hidden />
                    {l.city ? `${l.city}, ${l.country}` : l.country}
                  </span>
                  <span className="font-medium tabular-nums">{formatCount(l.visitors)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}
