"use client";

import { CalendarClock } from "lucide-react";

import { useBilling } from "@/components/billing/billing-provider";
import { Button } from "@/components/ui/button";
import { taskRunsExhausted } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/**
 * Above the task list: how many scheduled runs are left this period, and what a run is. When they are used up it says
 * the tasks are paused until they come back.
 */
export function TaskRunsNotice({ className }: { className?: string }) {
  const { entitlements, openUpgrade } = useBilling();
  if (!entitlements?.canUseAi) return null;

  const { used, limit, resetsAt } = entitlements.taskRuns;
  const resets = resetsAt ? dateFormat.format(new Date(resetsAt)) : null;
  const exhausted = taskRunsExhausted(entitlements);

  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm",
        exhausted ? "border-amber-500/30 bg-amber-500/5" : "bg-muted/30",
        className,
      )}
    >
      <CalendarClock className={cn("size-4 shrink-0", exhausted ? "text-amber-600 dark:text-amber-400" : "text-brand-accent")} />
      <p className="min-w-0 flex-1 leading-snug">
        {limit === null ? (
          <span className="font-medium">Unlimited scheduled runs on your plan.</span>
        ) : exhausted ? (
          <>
            <span className="font-medium">All {limit} scheduled runs used.</span>{" "}
            <span className="text-muted-foreground">Your tasks are paused{resets ? ` until ${resets}` : " until your runs start over"}. Nothing is deleted.</span>
          </>
        ) : (
          <>
            <span className="font-medium">
              {used} of {limit} scheduled runs used
            </span>
            <span className="text-muted-foreground"> this period{resets ? `, back on ${resets}` : ""}. Every time a task runs, on its schedule or with Run now, counts as one. A failed run isn&apos;t counted.</span>
          </>
        )}
      </p>
      {exhausted && (
        <Button size="sm" className="shrink-0 rounded-lg" onClick={() => openUpgrade("taskRuns")}>
          Upgrade
        </Button>
      )}
    </div>
  );
}
