import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, History } from "lucide-react";

import { RunList } from "@/components/scheduler/run-list";
import { SetupNotice } from "@/components/scheduler/setup-notice";
import { NextRun, RelativeTime, TaskActions, TaskStatusBadge } from "@/components/scheduler/task-parts";
import { requireUser } from "@/lib/auth/session";
import { formatInZone } from "@/lib/scheduler/cron";
import { failStaleRuns, getTask, listRuns, notebookOptions } from "@/lib/scheduler/service";
import { PAGE_TEMPLATES, isTemplate } from "@/lib/notebooks/templates";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser(`/dashboard/scheduled/${id}`);
  const task = await getTask(user.id, id);
  return { title: task ? `${task.name} · Scheduled tasks` : "Task not found" };
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

export default async function ScheduledTaskPage({ params }: Props) {
  const { id } = await params;
  const user = await requireUser(`/dashboard/scheduled/${id}`);
  await failStaleRuns(user.id);
  const task = await getTask(user.id, id);
  if (!task) notFound();
  const [runs, notebooks] = await Promise.all([listRuns(user.id, { taskId: id, limit: 50 }), notebookOptions(user.id)]);

  const finished = runs.filter((r) => r.status === "succeeded" || r.status === "failed");
  const succeeded = finished.filter((r) => r.status === "succeeded").length;
  const dest = task.destination;

  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-20 sm:px-6 sm:pt-8">
      <Link
        href="/dashboard/scheduled"
        className="inline-flex items-center gap-1.5 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" />
        Scheduled tasks
      </Link>

      <section className="mt-4 rounded-2xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{task.name}</h1>
              <TaskStatusBadge status={task.status} />
            </div>
            <NextRun task={task} />
          </div>
          <TaskActions task={task} notebooks={notebooks} />
        </div>

        {task.lastError && (
          <div className="mt-4">
            <SetupNotice problem={task.lastError} />
          </div>
        )}

        <dl className="mt-6 grid gap-5 border-t pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <Detail label="Schedule">
            {task.schedule}
            <span className="block text-xs font-normal text-muted-foreground">{task.timezone.replace(/_/g, " ")}</span>
          </Detail>
          <Detail label="Writes to">
            {dest.kind === "per_run" ? (
              <>
                A new notebook each run
                <span className="block text-xs font-normal text-muted-foreground">“{dest.title} · date”</span>
              </>
            ) : dest.notebookId ? (
              <Link href={`/notebooks/${dest.notebookId}`} className="inline-flex items-center gap-1 hover:underline">
                {dest.emoji} {dest.title}
                <ArrowUpRight className="size-3.5" />
              </Link>
            ) : (
              <span className="text-amber-600 dark:text-amber-400">Notebook deleted</span>
            )}
          </Detail>
          <Detail label="Agent">
            {task.model === "smart" ? "Smarter model" : "Faster model"}
            <span className="block text-xs font-normal text-muted-foreground">
              {task.useBrowser ? "Browses the web" : "No web browsing"} · {isTemplate(task.template) ? PAGE_TEMPLATES[task.template].name : "Blank"} pages
            </span>
          </Detail>
          <Detail label="Runs">
            {finished.length ? `${succeeded} of ${finished.length} succeeded` : "No runs yet"}
            <span className="block text-xs font-normal text-muted-foreground">
              Created <RelativeTime iso={task.createdAt} />
            </span>
          </Detail>
        </dl>

        <div className="mt-6 space-y-2">
          <h2 className="text-xs font-medium text-muted-foreground">Instructions</h2>
          <p className="rounded-xl bg-muted/50 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">{task.instructions}</p>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="runs-heading">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 id="runs-heading" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <History className="size-4.5 text-muted-foreground" />
            Execution history
          </h2>
          {task.nextRunAt && task.status === "active" && (
            <p className="text-xs text-muted-foreground">Next: {formatInZone(new Date(task.nextRunAt), task.timezone, { timeZoneName: "short" })}</p>
          )}
        </div>
        {runs.length ? (
          <RunList runs={runs} showTask={false} />
        ) : (
          <p className="rounded-2xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
            No runs yet. Use <span className="font-medium text-foreground">Run now</span> to try it, or wait for the next scheduled time.
          </p>
        )}
      </section>
    </main>
  );
}
