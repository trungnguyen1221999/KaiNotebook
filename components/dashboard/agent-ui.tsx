"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CalendarCheck2, CalendarClock, CalendarX2, Check, Pause, Play, RotateCcw, Trash2, Zap } from "lucide-react";

import { CoverArt } from "@/components/notebooks/cover-art";
import { RunList } from "@/components/scheduler/run-list";
import { ScheduleForm } from "@/components/scheduler/schedule-form";
import { NextRun, RunStatusBadge, TaskMeta, TaskStatusBadge, useTaskActions } from "@/components/scheduler/task-parts";
import { Button } from "@/components/ui/button";
import { BrandIcon } from "@/components/ui/brand-icon";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import type { AgentChat, ChatMessage } from "@/components/workspace/agent/use-agent-chat";
import { createScheduledTask, deleteScheduledTask, updateScheduledTask } from "@/lib/scheduler/actions";
import type { ChatUI, TaskSummary, UIState } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

/**
 * Generative UI for the dashboard agent: what each `ui` event looks like in
 * the chat, and what the user can do with it. Outcomes are recorded on the
 * message (`setUIState`) so the agent sees them in the next turn.
 */

type BlockProps<K extends ChatUI["kind"]> = {
  ui: Extract<ChatUI, { kind: K }>;
  setState: (state: UIState) => void;
  chat: AgentChat;
  latest: boolean;
};

export function renderDashboardUI(chat: AgentChat) {
  return function DashboardUI(message: ChatMessage) {
    const latest = chat.messages.at(-1)?.id === message.id;
    return (
      <div className="flex flex-col gap-2">
        {message.ui?.map((ui) => {
          const setState = (state: UIState) => chat.setUIState(message.id, ui.id, state);
          const props = { setState, chat, latest };
          switch (ui.kind) {
            case "schedule_form":
              return <ScheduleFormBlock key={ui.id} ui={ui} {...props} />;
            case "notebook":
              return <NotebookBlock key={ui.id} ui={ui} {...props} />;
            case "task":
              return <TaskBlock key={ui.id} ui={ui} {...props} />;
            case "tasks":
              return <TasksBlock key={ui.id} ui={ui} {...props} />;
            case "runs":
              return ui.runs.length ? (
                <RunList key={ui.id} runs={ui.runs} compact />
              ) : (
                <EmptyLine key={ui.id}>No runs yet.</EmptyLine>
              );
            case "confirm_delete":
              return <ConfirmDeleteBlock key={ui.id} ui={ui} {...props} />;
            case "question":
              return <QuestionBlock key={ui.id} ui={ui} {...props} />;
          }
        })}
      </div>
    );
  };
}

function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-xl border bg-card p-3 shadow-sm shadow-black/[0.03]", className)}>{children}</div>;
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed px-3 py-2.5 text-center text-xs text-muted-foreground">{children}</p>;
}

/* -------------------------------------------------------------------------- */
/* Schedule form                                                              */
/* -------------------------------------------------------------------------- */

function ScheduleFormBlock({ ui, setState }: BlockProps<"schedule_form">) {
  const router = useRouter();
  const state = ui.state ?? { status: "open" };
  const editing = !!ui.taskId;

  if (state.status === "confirmed") return <ScheduledCard task={state.task} edited={editing} />;

  if (state.status === "cancelled") {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">
        <CalendarX2 className="size-3.5" />
        <span className="flex-1">Schedule for “{ui.draft.name}” dismissed</span>
        <Button size="xs" variant="ghost" onClick={() => setState({ status: "open" })}>
          <RotateCcw data-icon="inline-start" />
          Reopen
        </Button>
      </div>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center gap-2.5 border-b bg-brand-accent/[0.07] px-3 py-2.5">
        <BrandIcon className="size-7 rounded-lg shadow-sm shadow-brand/30">
          <CalendarClock className="size-3.5" />
        </BrandIcon>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{editing ? "Review changes" : "Review your schedule"}</p>
          <p className="truncate text-[11px] text-muted-foreground">{ui.note ?? "Change anything, then confirm."}</p>
        </div>
      </div>
      <div className="p-3">
        <ScheduleForm
          compact
          initial={ui.draft}
          notebooks={ui.notebooks}
          submitLabel={editing ? "Save changes" : "Schedule task"}
          cancelLabel="Dismiss"
          onCancel={() => setState({ status: "cancelled" })}
          onSubmit={async (draft) => {
            const result = ui.taskId ? await updateScheduledTask(ui.taskId, draft) : await createScheduledTask(draft);
            if (result.ok) {
              setState({ status: "confirmed", task: result.task });
              toast.add({ title: editing ? "Task updated" : `Scheduled “${result.task.name}”` });
              router.refresh();
            }
            return result;
          }}
        />
      </div>
    </Card>
  );
}

function ScheduledCard({ task, edited }: { task: TaskSummary; edited?: boolean }) {
  return (
    <Card className="border-emerald-500/30 bg-emerald-500/[0.04]">
      <div className="flex items-start gap-2.5">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-white">
          <CalendarCheck2 className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{edited ? "Changes saved" : "Scheduled"} · {task.name}</p>
          <TaskMeta task={task} className="mt-1 gap-x-3" />
          <div className="mt-1.5">
            <NextRun task={task} />
          </div>
        </div>
      </div>
      <TaskButtons task={task} />
    </Card>
  );
}

/** Run now / pause / manage, for a task card in the chat. */
function TaskButtons({ task: initial }: { task: TaskSummary }) {
  const [task, setTask] = useState(initial);
  const { pending, toggle, runNow } = useTaskActions(task, { onChange: (t) => t && setTask(t) });
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      <Button size="xs" variant="outline" onClick={runNow} disabled={pending}>
        {pending ? <Spinner className="size-3" /> : <Zap data-icon="inline-start" />}
        Run now
      </Button>
      <Button size="xs" variant="ghost" onClick={toggle} disabled={pending}>
        {task.status === "active" ? <Pause data-icon="inline-start" /> : <Play data-icon="inline-start" />}
        {task.status === "active" ? "Pause" : "Resume"}
      </Button>
      <span className="flex-1" />
      <Button size="xs" variant="ghost" nativeButton={false} render={<Link href={`/dashboard/scheduled/${task.id}`} />}>
        Manage
        <ArrowUpRight data-icon="inline-end" />
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Notebooks and tasks                                                        */
/* -------------------------------------------------------------------------- */

function NotebookBlock({ ui }: BlockProps<"notebook">) {
  const nb = ui.notebook;
  return (
    <Link
      href={`/notebooks/${nb.id}`}
      className="group flex items-center gap-3 rounded-xl border bg-card p-2.5 pr-3 shadow-sm shadow-black/[0.03] transition-colors outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <CoverArt cover={nb.cover} minimal className="flex h-14 w-11 shrink-0 items-center justify-center rounded-l-sm rounded-r-lg shadow-md shadow-black/10">
        <span className="relative text-lg">{nb.emoji}</span>
      </CoverArt>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          <Check className="size-3" />
          Notebook created
        </p>
        <p className="truncate text-sm font-semibold">{nb.title}</p>
      </div>
      <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
    </Link>
  );
}

const ACTION_LABEL = { paused: "Paused", resumed: "Resumed", started: "Run started" } as const;

function TaskBlock({ ui }: BlockProps<"task">) {
  const task = ui.task;
  return (
    <Card>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {ui.action && <p className="text-[11px] font-medium text-brand-accent">{ACTION_LABEL[ui.action]}</p>}
          <p className="truncate text-sm font-semibold">{task.name}</p>
        </div>
        <TaskStatusBadge status={task.status} />
      </div>
      <TaskMeta task={task} className="mt-1.5 gap-x-3" />
      {ui.action === "started" && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Spinner className="size-3" />
          Running now — results appear in Run history in a few minutes.
        </p>
      )}
      <TaskButtons task={task} />
    </Card>
  );
}

function TasksBlock({ ui }: BlockProps<"tasks">) {
  if (!ui.tasks.length) return <EmptyLine>No scheduled tasks yet.</EmptyLine>;
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {ui.tasks.map((t) => (
        <li key={t.id}>
          <Link href={`/dashboard/scheduled/${t.id}`} className="flex items-center gap-3 px-3 py-2.5 transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/50">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{t.name}</p>
              <p className="truncate text-xs text-muted-foreground">{t.schedule}</p>
            </div>
            {t.lastStatus && <RunStatusBadge status={t.lastStatus} />}
            <TaskStatusBadge status={t.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/* Confirmations and questions                                                */
/* -------------------------------------------------------------------------- */

function ConfirmDeleteBlock({ ui, setState }: BlockProps<"confirm_delete">) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const state = ui.state ?? { status: "open" };

  if (state.status === "deleted") {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">
        <Trash2 className="size-3.5" />“{ui.task.name}” deleted
      </p>
    );
  }
  if (state.status === "cancelled") {
    return <p className="rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">Kept “{ui.task.name}”</p>;
  }

  return (
    <Card className="border-destructive/30">
      <p className="text-sm font-semibold">Delete “{ui.task.name}”?</p>
      <p className="mt-0.5 text-xs text-muted-foreground">The schedule stops and its run history is removed. Notebooks it wrote are kept.</p>
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      <div className="mt-3 flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => setState({ status: "cancelled" })}>
          Keep it
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await deleteScheduledTask(ui.task.id);
              if (!result.ok) return setError(result.error);
              setState({ status: "deleted" });
              router.refresh();
            })
          }
        >
          {pending ? <Spinner className="size-3.5" /> : <Trash2 data-icon="inline-start" />}
          Delete
        </Button>
      </div>
    </Card>
  );
}

function QuestionBlock({ ui, setState, chat, latest }: BlockProps<"question">) {
  const state = ui.state;
  const answered = state?.status === "answered" ? state.answer : null;
  const disabled = !!answered || !latest || chat.busy;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{ui.question}</p>
      <div className="flex flex-wrap gap-1.5">
        {ui.options.map((o) => (
          <button
            key={o}
            type="button"
            disabled={disabled}
            onClick={() => {
              setState({ status: "answered", answer: o });
              void chat.send(o);
            }}
            className={cn(
              "h-8 rounded-full border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              answered === o
                ? "border-brand-accent/50 bg-brand-accent/10 text-brand-accent"
                : "bg-background hover:border-brand-accent/60 hover:bg-brand-accent/5 disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-background",
            )}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
