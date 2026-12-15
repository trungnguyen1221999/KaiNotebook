"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";

import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatDay, formatMoney } from "@/lib/admin/format";
import type { RevenueDay } from "@/lib/admin/types";

const METRICS = [
  { key: "net", label: "Net" },
  { key: "gross", label: "Collected" },
  { key: "refunded", label: "Refunded" },
] as const satisfies readonly { key: keyof Omit<RevenueDay, "day">; label: string }[];

type Metric = (typeof METRICS)[number]["key"];

/** Money per day over the range: what was collected, given back, or both together; with a comparison, the other period is drawn as paler bars beside it. */
export function RevenueChart({ days, previousDays, currency }: { days: RevenueDay[]; previousDays: RevenueDay[] | null; currency: string }) {
  const [metric, setMetric] = useState<Metric>("net");
  const label = METRICS.find((m) => m.key === metric)!.label;
  const config = {
    [metric]: { label, color: "var(--brand-accent)" },
    previous: { label: `${label} (compared)`, color: "var(--muted-foreground)" },
  } satisfies ChartConfig;
  // The two periods are as long as each other, so the n-th day of one lines up with the n-th day of the other.
  const data = days.map((d, i) => ({ ...d, previous: previousDays?.[i]?.[metric] }));
  const money = (value: number) => formatMoney(value, currency);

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
        <BarChart data={data} margin={{ left: 0, right: 8, top: 8 }} barGap={2}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={formatDay} />
          <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => money(v)} />
          <ReferenceLine y={0} stroke="var(--border)" />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={
              <ChartTooltipContent
                labelFormatter={(value) => formatDay(String(value))}
                formatter={(value, name) => (
                  <div className="flex w-full items-center justify-between gap-4">
                    <span className="text-muted-foreground">{config[name as keyof typeof config]?.label ?? String(name)}</span>
                    <span className="font-medium tabular-nums">{money(Number(value))}</span>
                  </div>
                )}
              />
            }
          />
          {previousDays && <Bar dataKey="previous" fill="var(--color-previous)" fillOpacity={0.45} radius={[3, 3, 0, 0]} isAnimationActive={false} />}
          <Bar dataKey={metric} fill={`var(--color-${metric})`} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </div>
  );
}
