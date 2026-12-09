"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, ExternalLink, Hand, History, Timer, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AgentMarkdown } from "@/components/workspace/agent/agent-markdown";
import { AutoRefresh, RelativeTime, RunStatusBadge } from "@/components/scheduler/task-parts";
import { formatDuration, runHref, type RunSummary } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

/** A run's history rows, newest first. Expands to the agent's summary, its steps and the sources it visited. */
export function RunList({ runs, showTask = true, compact = false }: { runs: RunSummary[]; showTask?: boolean; compact?: boolean }) {
  const live = runs.some((r) => r.status === "running" || r.status === "queued");
  return (
    <>
      <AutoRefresh when={live} />
      <ul className={cn("divide-y overflow-hidden rounded-2xl border bg-card", compact && "rounded-xl")}>
        {runs.map((run, i) => (
          <RunRow key={run.id} run={run} showTask={showTask} compact={compact} defaultOpen={!compact && i === 0 && run.status !== "queued"} />
        ))}
      </ul>
    </>
  );
}

function RunRow({ run, showTask, compact, defaultOpen }: { run: RunSummary; showTask: boolean; compact: boolean; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const href = runHref(run);
  const when = run.startedAt ?? run.createdAt;
  const running = run.status === "running" || run.status === "queued";
  const sources = run.steps.filter((s) => s.url);

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex w-full items-center gap-3 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/50",
          compact ? "px-3 py-2.5" : "px-4 py-3",
        )}
      >
        <RunStatusBadge status={run.status} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{showTask ? run.taskName : run.notebookTitle ?? "Run"}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <RelativeTime iso={when} />
            {run.trigger === "manual" && (
              <span className="inline-flex items-center gap-1">
                <Hand className="size-3" />
                Manual
              </span>
            )}
            {run.durationMs != null && (
              <span className="inline-flex items-center gap-1">
                <Timer className="size-3" />
                {formatDuration(run.durationMs)}
              </span>
            )}
            {showTask && run.notebookTitle && !compact && <span className="hidden truncate sm:inline">→ {run.notebookTitle}</span>}
          </p>
        </div>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className={cn("space-y-3 border-t bg-muted/20", compact ? "px-3 py-3" : "px-4 py-4 sm:pl-[6.5rem]")}>
          {run.error && (
            <p className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive dark:bg-destructive/20">
              <TriangleAlert className="mt-px size-3.5 shrink-0" />
              {run.error}
            </p>
          )}

          {run.summary ? (
            <div className="text-sm">
              <AgentMarkdown text={run.summary} />
            </div>
          ) : running ? (
            <p className="text-sm text-muted-foreground">{run.status === "queued" ? "Waiting to start…" : "The agent is working on it…"}</p>
          ) : (
            !run.error && <p className="text-sm text-muted-foreground">No summary.</p>
          )}

          {run.steps.length > 0 && (
            <details className="group/steps" open={running}>
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                <History className="size-3.5" />
                {run.steps.length} step{run.steps.length === 1 ? "" : "s"}
                {sources.length > 0 && ` · ${sources.length} page${sources.length === 1 ? "" : "s"} visited`}
                <ChevronDown className="size-3.5 transition-transform group-open/steps:rotate-180" />
              </summary>
              <ol className="mt-2 space-y-1 border-l pl-3">
                {run.steps.map((s, i) => (
                  <li key={i} className="relative text-xs text-muted-foreground">
                    <span aria-hidden className="absolute top-1.5 -left-[15px] size-1.5 rounded-full bg-border" />
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 hover:text-foreground hover:underline">
                        <span className="truncate">{s.label}</span>
                        <ExternalLink className="size-3 shrink-0" />
                      </a>
                    ) : (
                      s.label
                    )}
                    <span className="ml-1.5 tabular-nums opacity-60">{formatDuration(s.at)}</span>
                  </li>
                ))}
              </ol>
            </details>
          )}

          {href && run.changes > 0 && (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={href} />}>
              Open in {run.notebookTitle ? `“${run.notebookTitle}”` : "notebook"}
              <ArrowUpRight data-icon="inline-end" />
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
