"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatDay } from "@/lib/admin/format";
import type { DayStats } from "@/lib/admin/types";

const METRICS = [
  { key: "signups", label: "Sign-ups" },
  { key: "aiUses", label: "AI uses" },
  { key: "taskRuns", label: "Task runs" },
  { key: "runs", label: "Scheduled runs" },
] as const satisfies readonly { key: keyof Omit<DayStats, "day">; label: string }[];

type Metric = (typeof METRICS)[number]["key"];

/** One number per day over the chosen range; the buttons switch which one is drawn. With a comparison, the other period is drawn dashed, day by day. */
export function ActivityChart({ days, previousDays }: { days: DayStats[]; previousDays: DayStats[] | null }) {
  const [metric, setMetric] = useState<Metric>("signups");
  const label = METRICS.find((m) => m.key === metric)!.label;
  const config = {
    [metric]: { label, color: "var(--brand-accent)" },
    previous: { label: `${label} (compared)`, color: "var(--muted-foreground)" },
  } satisfies ChartConfig;
  // The two periods are as long as each other, so the n-th day of one lines up with the n-th day of the other.
  const data = days.map((d, i) => ({ ...d, previous: previousDays?.[i]?.[metric] }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chart metric">
        {METRICS.map((m) => (
          <Button key={m.key} size="sm" variant={metric === m.key ? "secondary" : "ghost"} aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}>
            {m.label}
          </Button>
        ))}
      </div>
      <ChartContainer config={config} className="h-64 w-full">
        <AreaChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="activity-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={`var(--color-${metric})`} stopOpacity={0.35} />
              <stop offset="100%" stopColor={`var(--color-${metric})`} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={formatDay} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={(value) => formatDay(String(value))} />} />
          <Area dataKey={metric} type="monotone" stroke={`var(--color-${metric})`} strokeWidth={2} fill="url(#activity-fill)" />
          {previousDays && <Area dataKey="previous" type="monotone" stroke="var(--color-previous)" strokeWidth={1.5} strokeDasharray="4 4" fill="none" />}
        </AreaChart>
      </ChartContainer>
    </div>
  );
}
