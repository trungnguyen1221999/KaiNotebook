import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * How a number compares with the same number of days before: "↑ 12%" or "↓ 8%". With nothing to compare to (the stretch before
 * had none) it says so instead of showing an infinite percentage. `badWhenUp` is for numbers that should fall, such as failed runs.
 */
export function Delta({ current, previous, badWhenUp = false, className }: { current: number; previous: number | undefined; badWhenUp?: boolean; className?: string }) {
  // Comparing is switched off.
  if (previous === undefined) return null;
  if (current === previous) {
    return (
      <span className={cn("inline-flex items-center gap-0.5 text-xs text-muted-foreground", className)}>
        <Minus className="size-3" aria-hidden />
        No change
      </span>
    );
  }
  if (previous === 0) {
    return <span className={cn("text-xs text-muted-foreground", className)}>New · none before</span>;
  }

  const percent = Math.round(((current - previous) / previous) * 100);
  const up = percent > 0;
  const good = up !== badWhenUp;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", good ? "text-emerald-700 dark:text-emerald-400" : "text-destructive", className)}>
      <Icon className="size-3.5" aria-hidden />
      {Math.abs(percent)}%
      <span className="sr-only">{up ? "up" : "down"} from {previous}</span>
    </span>
  );
}
