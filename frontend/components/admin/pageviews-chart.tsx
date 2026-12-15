"use client";

import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

const config = { views: { label: "Page views", color: "var(--brand-accent)" } } satisfies ChartConfig;

/** Page views for each of the last 30 minutes, the current minute last ("now"). */
export function PageviewsChart({ minutes }: { minutes: { minute: string; views: number }[] }) {
  const data = minutes.map((m, i) => ({ label: i === minutes.length - 1 ? "now" : `-${minutes.length - 1 - i}m`, views: m.views }));
  const ticks = [0, 6, 12, 18, 24, data.length - 1].filter((i) => i < data.length).map((i) => data[i].label);

  return (
    <ChartContainer config={config} className="h-60 w-full">
      <BarChart data={data} margin={{ top: 18, left: 0, right: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" ticks={ticks} tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel={false} />} />
        <Bar dataKey="views" fill="var(--color-views)" radius={2} isAnimationActive={false}>
          <LabelList dataKey="views" position="top" className="fill-muted-foreground text-[10px]" formatter={(v: unknown) => (typeof v === "number" && v > 0 ? v : "")} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
