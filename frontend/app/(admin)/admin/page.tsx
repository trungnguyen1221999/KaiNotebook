import type { Metadata } from "next";
import { BookOpen, CalendarClock, CircleAlert, Sparkles, TrendingUp, UserPlus, Users, Wallet } from "lucide-react";

import { ActivityChart } from "@/components/admin/activity-chart";
import { ServiceBadge } from "@/components/admin/badges";
import { AutoRefresh } from "@/components/admin/auto-refresh";
import { DateRangePicker } from "@/components/admin/date-range-picker";
import { Delta } from "@/components/admin/delta";
import { StatCard } from "@/components/admin/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCount, formatDate, formatMoney } from "@/lib/admin/format";
import { isIsoDay, parseCompare } from "@/lib/admin/range";
import { getAdminOverview } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Admin · Kai NoteBook" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminOverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const from = first(params.from);
  const to = first(params.to);
  const compare = parseCompare(first(params.compare));
  const refresh = first(params.refresh) === "1";
  // Anything that isn't a day is dropped, so the backend's default (the last 30 days) applies.
  const o = await getAdminOverview({ from: isIsoDay(from) ? from : undefined, to: isIsoDay(to) ? to : undefined, compare });
  const { current: c, previous: p } = o;

  const failureRate = c.runs > 0 ? Math.round((c.failedRuns / c.runs) * 100) : 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Overview</h2>
          <p className="text-sm text-muted-foreground">
            {o.compareFrom && o.compareTo
              ? `Compared with ${o.compareFrom === o.compareTo ? formatDate(o.compareFrom) : `${formatDate(o.compareFrom)} – ${formatDate(o.compareTo)}`}.`
              : "Not compared with another period."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <AutoRefresh on={refresh} />
          <DateRangePicker from={o.from} to={o.to} compare={compare} today={new Date().toISOString().slice(0, 10)} />
        </div>
      </div>

      <section aria-label="In this range" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sign-ups" value={formatCount(c.signups)} icon={UserPlus} hint={<Delta current={c.signups} previous={p?.signups} />} />
        <StatCard label="Notebooks created" value={formatCount(c.notebooksCreated)} icon={BookOpen} hint={<Delta current={c.notebooksCreated} previous={p?.notebooksCreated} />} />
        <StatCard label="AI uses" value={formatCount(c.aiUses)} icon={TrendingUp} hint={<Delta current={c.aiUses} previous={p?.aiUses} />} />
        <StatCard label="Task runs" value={formatCount(c.taskRuns)} icon={CalendarClock} hint={<Delta current={c.taskRuns} previous={p?.taskRuns} />} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>Per day, across the range. AI uses and task runs are counted from when the usage log began.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActivityChart days={o.days} previousDays={o.previousDays} />
        </CardContent>
      </Card>

      <section aria-label="Scheduled runs in this range" className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Scheduled runs" value={formatCount(c.runs)} icon={CalendarClock} hint={<Delta current={c.runs} previous={p?.runs} />} />
        <StatCard
          label="Failed runs"
          value={formatCount(c.failedRuns)}
          icon={CircleAlert}
          hint={
            <span className="inline-flex items-center gap-2">
              <Delta current={c.failedRuns} previous={p?.failedRuns} badWhenUp />
              <span>{failureRate}% of runs</span>
            </span>
          }
          tone={failureRate >= 20 ? "warn" : "default"}
        />
        <StatCard label="Stuck right now" value={formatCount(o.stuckRuns)} icon={CircleAlert} hint="Queued or running far too long" tone={o.stuckRuns > 0 ? "warn" : "default"} />
      </section>

      <h3 className="pt-2 text-sm font-medium text-muted-foreground">Right now</h3>
      <section aria-label="Right now" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Users" value={formatCount(o.users)} icon={Users} hint={`${formatCount(o.googleUsers)} Google · ${formatCount(o.guests)} guests · ${o.admins} admin${o.admins === 1 ? "" : "s"}`} />
        <StatCard label="Notebooks" value={formatCount(o.notebooks)} icon={BookOpen} hint="Across all accounts" />
        <StatCard label="Paying subscribers" value={formatCount(o.activeSubscribers)} icon={Sparkles} hint={o.pastDueSubscribers > 0 ? `${o.pastDueSubscribers} with a failed payment` : "No failed payments"} />
        <StatCard label="Monthly revenue" value={formatMoney(o.monthlyRecurringRevenue, o.currency)} icon={Wallet} hint="Recurring, from paid-up subscriptions" />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>System</CardTitle>
          <CardDescription>Which outside services are set up</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <li><ServiceBadge on={o.system.ai} label="AI model" /></li>
            <li><ServiceBadge on={o.system.webSearch} label="Web search" /></li>
            <li><ServiceBadge on={o.system.videoSearch} label="YouTube search" /></li>
            <li><ServiceBadge on={o.system.voice} label="Voice notes" /></li>
            <li><ServiceBadge on={o.system.payments} label="Payments (Stripe)" testMode={o.system.paymentsTestMode} /></li>
          </ul>
        </CardContent>
      </Card>
    </>
  );
}
