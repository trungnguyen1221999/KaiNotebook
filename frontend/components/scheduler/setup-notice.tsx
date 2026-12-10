import { TriangleAlert } from "lucide-react";

/** Shown when scheduling can't work in this environment (no Jobs keys, or no public URL). */
export function SetupNotice({ problem }: { problem: string }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="space-y-0.5">
        <p className="font-medium">Schedules can’t run yet</p>
        <p className="text-muted-foreground">{problem} “Run now” still works here for testing.</p>
      </div>
    </div>
  );
}
