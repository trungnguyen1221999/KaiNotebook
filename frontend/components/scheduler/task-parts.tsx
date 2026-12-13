"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNowStrict } from "date-fns";
import {
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  CirclePause,
  EllipsisVertical,
  Globe,
  NotebookPen,
  Pause,
  Pencil,
  Play,
  Trash2,
  TriangleAlert,
  XCircle,
  Zap,
} from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ScheduleForm } from "@/components/scheduler/schedule-form";
import { deleteScheduledTask, runScheduledTaskNow, setScheduledTaskEnabled, updateScheduledTask } from "@/lib/scheduler/actions";
import { formatInZone } from "@/lib/scheduler/cron";
import { taskToDraft, type NotebookOption, type RunStatus, type TaskSummary } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Status                                                                     */
/* -------------------------------------------------------------------------- */

const RUN_STATUS: Record<RunStatus, { label: string; icon: typeof CheckCircle2; className: string }> = {
  queued: { label: "Queued", icon: CircleDashed, className: "bg-muted text-muted-foreground" },
  running: { label: "Running", icon: CircleDashed, className: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  succeeded: { label: "Succeeded", icon: CheckCircle2, className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  failed: { label: "Failed", icon: XCircle, className: "bg-destructive/10 text-destructive" },
};

export function RunStatusBadge({ status, className }: { status: RunStatus; className?: string }) {
  const s = RUN_STATUS[status];
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11px] font-medium", s.className, className)}>
      {status === "running" ? <Spinner className="size-3" /> : <s.icon className="size-3" />}
      {s.label}
    </span>
  );
}

export function TaskStatusBadge({ status }: { status: TaskSummary["status"] }) {
  return status === "active" ? (
    <span className="inline-flex h-5 items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
      <span className="relative flex size-1.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" />
        <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
      </span>
      Active
    </span>
  ) : (
    <span className="inline-flex h-5 items-center gap-1 rounded-full bg-amber-500/10 px-2 text-[11px] font-medium text-amber-700 dark:text-amber-300">
      <CirclePause className="size-3" />
      Paused
    </span>
  );
}

/** "in 3 hours" / "5 minutes ago", rendered after mount to avoid server/client clock mismatch. */
export function RelativeTime({ iso, className }: { iso: string; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setText(formatDistanceToNowStrict(new Date(iso), { addSuffix: true }));
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [iso]);
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString()} className={className}>
      {text ?? "…"}
    </time>
  );
}

/** Refreshes server data on an interval while something is in progress. */
export function AutoRefresh({ when, every = 4000 }: { when: boolean; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!when) return;
    const timer = setInterval(() => router.refresh(), every);
    return () => clearInterval(timer);
  }, [when, every, router]);
  return null;
}

/* -------------------------------------------------------------------------- */
/* Task summary line                                                          */
/* -------------------------------------------------------------------------- */

export function TaskMeta({ task, className }: { task: TaskSummary; className?: string }) {
  const dest =
    task.destination.kind === "per_run"
      ? `New notebook each run · “${task.destination.title}”`
      : task.destination.title
        ? `${task.destination.emoji ?? "📓"} ${task.destination.title}`
        : "Notebook deleted — edit to pick another";
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      <li className="flex items-center gap-1.5">
        <CalendarClock className="size-3.5" />
        {task.schedule}
      </li>
      <li className={cn("flex min-w-0 items-center gap-1.5", !task.destination.title && "text-amber-600 dark:text-amber-400")}>
        <NotebookPen className="size-3.5 shrink-0" />
        <span className="truncate">{dest}</span>
      </li>
      <li className="flex items-center gap-1.5">
        <Globe className="size-3.5" />
        Web
      </li>
    </ul>
  );
}

export function NextRun({ task }: { task: TaskSummary }) {
  if (task.status === "paused") return <span className="text-xs text-muted-foreground">Paused</span>;
  if (!task.nextRunAt) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className="text-xs text-muted-foreground" title={formatInZone(new Date(task.nextRunAt), task.timezone, { timeZoneName: "short" })}>
      Next <RelativeTime iso={task.nextRunAt} className="font-medium text-foreground" />
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

type ActionHandlers = {
  /** Called with the updated task, or null once deleted. */
  onChange?: (task: TaskSummary | null, action: "paused" | "resumed" | "started" | "edited" | "deleted") => void;
};

/** Pause/resume, run now, edit and delete for one task. */
export function useTaskActions(task: TaskSummary, { onChange }: ActionHandlers = {}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const toggle = () =>
    startTransition(async () => {
      const result = await setScheduledTaskEnabled(task.id, task.status !== "active");
      if (!result.ok) return void toast.add({ title: "Couldn't update the task", description: result.error, type: "error" });
      onChange?.(result.task, result.task.status === "active" ? "resumed" : "paused");
      toast.add({ title: result.task.status === "active" ? `Resumed “${task.name}”` : `Paused “${task.name}”` });
      router.refresh();
    });

  const runNow = (countAsNextRun = false) =>
    startTransition(async () => {
      const result = await runScheduledTaskNow(task.id, countAsNextRun);
      if (!result.ok) return void toast.add({ title: "Couldn't start the run", description: result.error, type: "error" });
      onChange?.(result.task, "started");
      toast.add({ title: `Running “${task.name}”`, description: "Results appear in Run history in a few minutes." });
      router.refresh();
    });

  return { pending, toggle, runNow };
}

/** Asks whether a manual run is just a trial or replaces the next scheduled one. */
function RunNowDialog({ task, open, onOpenChange, onRun }: { task: TaskSummary; open: boolean; onOpenChange: (open: boolean) => void; onRun: (countAsNextRun: boolean) => void }) {
  const next = task.nextRunAt ? formatInZone(new Date(task.nextRunAt), task.timezone, { timeZoneName: "short" }) : null;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-brand-accent/10 text-brand-accent">
            <Zap />
          </AlertDialogMedia>
          <AlertDialogTitle>Run “{task.name}” now?</AlertDialogTitle>
          <AlertDialogDescription>
            {next ? `It's scheduled to run next on ${next}. ` : ""}Is this just a trial, or should it replace that run?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:flex-wrap">
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              onRun(false);
            }}
          >
            Just a trial
          </Button>
          <Button
            onClick={() => {
              onOpenChange(false);
              onRun(true);
            }}
          >
            Replace the next run
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function TaskActions({
  task,
  notebooks,
  onChange,
  showRunNow = true,
}: ActionHandlers & { task: TaskSummary; notebooks: NotebookOption[]; showRunNow?: boolean }) {
  const { pending, toggle, runNow } = useTaskActions(task, { onChange });
  const [dialog, setDialog] = useState<"edit" | "delete" | "run" | null>(null);
  const active = task.status === "active";
  // A paused task has no next run to replace, so there is nothing to ask.
  const startRun = () => (active && task.nextRunAt ? setDialog("run") : runNow());

  return (
    <div className="flex items-center gap-1">
      {showRunNow && (
        <Button size="sm" variant="outline" onClick={startRun} disabled={pending}>
          {pending ? <Spinner className="size-3.5" /> : <Zap data-icon="inline-start" />}
          Run now
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={toggle} disabled={pending} aria-label={active ? "Pause" : "Resume"}>
        {active ? <Pause data-icon="inline-start" /> : <Play data-icon="inline-start" />}
        <span className="hidden sm:inline">{active ? "Pause" : "Resume"}</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`More options for ${task.name}`}
          className="flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted"
        >
          <EllipsisVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6} className="w-44">
          <DropdownMenuItem className="py-1.5" onClick={() => setDialog("edit")}>
            <Pencil />
            Edit task
          </DropdownMenuItem>
          {!showRunNow && (
            <DropdownMenuItem className="py-1.5" onClick={startRun}>
              <Zap />
              Run now
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" className="py-1.5" onClick={() => setDialog("delete")}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <RunNowDialog task={task} open={dialog === "run"} onOpenChange={(o) => setDialog(o ? "run" : null)} onRun={runNow} />
      <EditTaskDialog task={task} notebooks={notebooks} open={dialog === "edit"} onOpenChange={(o) => setDialog(o ? "edit" : null)} onChange={onChange} />
      <DeleteTaskDialog task={task} open={dialog === "delete"} onOpenChange={(o) => setDialog(o ? "delete" : null)} onChange={onChange} />
    </div>
  );
}

export function EditTaskDialog({
  task,
  notebooks,
  open,
  onOpenChange,
  onChange,
}: ActionHandlers & { task: TaskSummary; notebooks: NotebookOption[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto rounded-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">Edit scheduled task</DialogTitle>
          <DialogDescription>Changes apply from the next run.</DialogDescription>
        </DialogHeader>
        {open && (
          <ScheduleForm
            initial={taskToDraft(task)}
            notebooks={notebooks}
            submitLabel="Save changes"
            onCancel={() => onOpenChange(false)}
            onSubmit={async (draft) => {
              const result = await updateScheduledTask(task.id, draft);
              if (result.ok) {
                onOpenChange(false);
                onChange?.(result.task, "edited");
                toast.add({ title: "Task updated" });
                router.refresh();
              }
              return result;
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function DeleteTaskDialog({
  task,
  open,
  onOpenChange,
  onChange,
}: ActionHandlers & { task: TaskSummary; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const onDelete = () =>
    startTransition(async () => {
      const result = await deleteScheduledTask(task.id);
      if (!result.ok) return setError(result.error);
      onOpenChange(false);
      onChange?.(null, "deleted");
      toast.add({ title: `Deleted “${task.name}”` });
      router.refresh();
    });

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (next) setError(null);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent className="rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <Trash2 />
          </AlertDialogMedia>
          <AlertDialogTitle>Delete “{task.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            The schedule stops and its run history is removed. Notebooks it already wrote are kept.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button disabled={pending} onClick={onDelete} className="bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30">
            {pending && <Spinner data-icon="inline-start" />}
            {pending ? "Deleting…" : "Delete task"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Task card                                                                  */
/* -------------------------------------------------------------------------- */

export function TaskCard({ task, notebooks }: { task: TaskSummary; notebooks: NotebookOption[] }) {
  return (
    <article className="group relative flex flex-col gap-3 rounded-2xl border bg-card p-4 transition-shadow hover:shadow-md hover:shadow-black/5 sm:p-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-xl",
            task.status === "active"
              ? "bg-brand text-brand-foreground shadow-md shadow-brand/25"
              : "bg-muted text-muted-foreground",
          )}
        >
          <CalendarClock className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/dashboard/tasks/${task.id}`}
              className="truncate font-semibold tracking-tight outline-none after:absolute after:inset-0 after:rounded-2xl hover:underline focus-visible:underline"
            >
              {task.name}
            </Link>
            <TaskStatusBadge status={task.status} />
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{task.instructions}</p>
        </div>
      </div>

      <TaskMeta task={task} />

      {task.lastError && (
        <p className="flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px size-3.5 shrink-0" />
          {task.lastError}
        </p>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <NextRun task={task} />
          {task.lastStatus && task.lastRunAt && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              Last <RunStatusBadge status={task.lastStatus} />
            </span>
          )}
        </div>
        {/* Above the card-wide link. */}
        <div className="relative z-10">
          <TaskActions task={task} notebooks={notebooks} />
        </div>
      </div>
    </article>
  );
}
