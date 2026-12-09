import { cn } from "@/lib/utils";

/** A usage bar: "3 of 5", or "12 · Unlimited" when `limit` is null. */
export function UsageMeter({ label, used, limit, hint }: { label: string; used: number; limit: number | null; hint?: string }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const full = limit !== null && used >= limit;
  return (
    <div className="rounded-xl border p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-sm tabular-nums">
          <span className={cn("font-semibold", full && "text-destructive")}>{used}</span>
          <span className="text-muted-foreground">{limit === null ? " · Unlimited" : ` of ${limit}`}</span>
        </p>
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit ?? used}
        aria-valuenow={used}
      >
        <div
          className={cn(
            "h-full rounded-full transition-all",
            limit === null ? "w-full bg-gradient-to-r from-emerald-400/50 to-teal-400/50" : full ? "bg-destructive" : "bg-brand",
          )}
          style={limit === null ? undefined : { width: `${pct}%` }}
        />
      </div>
      {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
