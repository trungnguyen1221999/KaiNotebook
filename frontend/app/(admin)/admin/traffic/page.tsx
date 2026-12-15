import type { Metadata } from "next";
import { Eye, MousePointerClick, Percent, UserPlus } from "lucide-react";

import { AutoRefresh } from "@/components/admin/auto-refresh";
import { DateRangePicker } from "@/components/admin/date-range-picker";
import { Delta } from "@/components/admin/delta";
import { FunnelCard } from "@/components/admin/funnel-card";
import { RankedList } from "@/components/admin/ranked-list";
import { StatCard } from "@/components/admin/stat-card";
import { TrafficChart } from "@/components/admin/traffic-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCount, formatDate } from "@/lib/admin/format";
import { isIsoDay, parseCompare } from "@/lib/admin/range";
import { getAdminTraffic } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Traffic · Admin · Kai NoteBook" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function TrafficPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const from = first(params.from);
  const to = first(params.to);
  const compare = parseCompare(first(params.compare));
  const refresh = first(params.refresh) === "1";
  // Anything that isn't a day is dropped, so the backend's default (the last 30 days) applies.
  const t = await getAdminTraffic({ from: isIsoDay(from) ? from : undefined, to: isIsoDay(to) ? to : undefined, compare });
  const { current: c, previous: p } = t;

  const pagesPerVisit = c.sessions > 0 ? (c.pageViews / c.sessions).toFixed(1) : "–";
  const signupRate = t.funnel.visits > 0 ? `${((t.funnel.signups / t.funnel.visits) * 100).toFixed(1)}%` : "–";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Traffic</h2>
          <p className="text-sm text-muted-foreground">
            {t.compareFrom && t.compareTo
              ? `Compared with ${t.compareFrom === t.compareTo ? formatDate(t.compareFrom) : `${formatDate(t.compareFrom)} – ${formatDate(t.compareTo)}`}.`
              : "Not compared with another period."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <AutoRefresh on={refresh} />
          <DateRangePicker from={t.from} to={t.to} compare={compare} today={new Date().toISOString().slice(0, 10)} />
        </div>
      </div>

      <section aria-label="In this range" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Visits" value={formatCount(c.sessions)} icon={MousePointerClick} hint={<Delta current={c.sessions} previous={p?.sessions} />} />
        <StatCard label="Page views" value={formatCount(c.pageViews)} icon={Eye} hint={<Delta current={c.pageViews} previous={p?.pageViews} />} />
        <StatCard label="Pages per visit" value={pagesPerVisit} icon={Percent} hint="Page views divided by visits" />
        <StatCard label="Sign-up rate" value={signupRate} icon={UserPlus} hint={`${formatCount(t.funnel.signups)} sign-ups from ${formatCount(t.funnel.visits)} visits`} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Visits</CardTitle>
          <CardDescription>Per day, across the range. Counted from when visitor tracking began.</CardDescription>
        </CardHeader>
        <CardContent>
          <TrafficChart days={t.days} previousDays={t.previousDays} />
        </CardContent>
      </Card>

      <FunnelCard funnel={t.funnel} />

      <div className="grid gap-4 lg:grid-cols-2">
        <RankedList title="Top pages" description="By page views" items={t.topPages.map((x) => ({ key: x.name, label: x.name, count: x.count }))} empty="No page views in this range." />
        <RankedList title="Where visitors came from" description="Other sites that sent visitors; direct visits are not listed" items={t.topReferrers.map((x) => ({ key: x.name, label: x.name, count: x.count }))} empty="No visits came from another site in this range." />
        <RankedList
          title="Countries"
          description="By visits"
          items={t.topCountries.map((x) => ({ key: x.countryCode, label: x.country, count: x.sessions }))}
          empty={t.geoConfigured ? "No visits with a known place in this range." : "Places are off: set Analytics:IpInfoToken."}
        />
        <RankedList
          title="Cities"
          description="By visits"
          items={t.topCities.map((x) => ({ key: `${x.countryCode}-${x.city}`, label: `${x.city}, ${x.country}`, count: x.sessions }))}
          empty={t.geoConfigured ? "No visits with a known city in this range." : "Places are off: set Analytics:IpInfoToken."}
        />
      </div>
    </>
  );
}
