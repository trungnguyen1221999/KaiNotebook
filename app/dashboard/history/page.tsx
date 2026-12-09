import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";

import { RunList } from "@/components/scheduler/run-list";
import { requireUser } from "@/lib/auth/session";
import { failStaleRuns, listRuns } from "@/lib/scheduler/service";
import type { RunStatus } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Run history · Kai NoteBook" };

const FILTERS: { id: "all" | RunStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "running", label: "Running" },
  { id: "succeeded", label: "Succeeded" },
  { id: "failed", label: "Failed" },
];

export default async function RunHistoryPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [user, { status }] = await Promise.all([requireUser("/dashboard/history"), searchParams]);
  await failStaleRuns(user.id);
  const all = await listRuns(user.id, { limit: 100 });
  const filter = FILTERS.some((f) => f.id === status) ? (status as (typeof FILTERS)[number]["id"]) : "all";
  const runs = filter === "all" ? all : all.filter((r) => (filter === "running" ? r.status === "running" || r.status === "queued" : r.status === filter));

  const count = (id: (typeof FILTERS)[number]["id"]) =>
    id === "all" ? all.length : all.filter((r) => (id === "running" ? r.status === "running" || r.status === "queued" : r.status === id)).length;

  return (
    <main className="mx-auto max-w-5xl px-4 pt-8 pb-20 sm:px-6 sm:pt-10">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Run history</h1>
          <p className="text-sm text-muted-foreground">Every time a scheduled task ran: what the agent found, where it wrote it, and the pages it visited.</p>
        </div>
      </section>

      <nav aria-label="Filter runs" className="mt-6 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const n = count(f.id);
          const active = filter === f.id;
          return (
            <Link
              key={f.id}
              href={f.id === "all" ? "/dashboard/history" : `/dashboard/history?status=${f.id}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                active ? "border-foreground/15 bg-foreground text-background" : "bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
              <span className={cn("tabular-nums", active ? "opacity-70" : "opacity-60")}>{n}</span>
            </Link>
          );
        })}
      </nav>

      <section className="mt-4">
        {runs.length ? (
          <RunList runs={runs} />
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-muted">
              <History className="size-6 text-muted-foreground" />
            </span>
            <p className="font-medium">{filter === "all" ? "No runs yet" : `No ${FILTERS.find((f) => f.id === filter)!.label.toLowerCase()} runs`}</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {filter === "all" ? (
                <>
                  Runs appear here when a <Link href="/dashboard/scheduled" className="font-medium text-foreground hover:underline">scheduled task</Link> comes due or you start one with Run now.
                </>
              ) : (
                "Try another filter."
              )}
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
