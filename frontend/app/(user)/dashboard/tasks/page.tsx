import type { Metadata } from "next";
import { CalendarClock, Newspaper, TrendingUp, Youtube } from "lucide-react";

import { NewTaskButton, type TaskPreset } from "@/components/scheduler/new-task-button";
import { TaskRunsNotice } from "@/components/scheduler/task-runs-notice";
import { AutoRefresh, TaskCard } from "@/components/scheduler/task-parts";
import { BrandIcon } from "@/components/ui/brand-icon";
import { requireUser } from "@/lib/auth/session";
import { listTasks, notebookOptions } from "@/lib/scheduler/service";

export const metadata: Metadata = { title: "Scheduled tasks · Kai NoteBook" };

const IDEAS: { icon: typeof TrendingUp; title: string; summary: string; preset: TaskPreset }[] = [
  {
    icon: TrendingUp,
    title: "Morning trends",
    summary: "Every morning at 8 AM, find trending topics and YouTube videos in my niche and write them into a notebook.",
    preset: {
      name: "Morning trends",
      instructions: "Find today's trending topics and popular YouTube videos in my niche (replace this with your topic), and write the top 10 with links.",
      frequency: { kind: "daily", time: "08:00" },
    },
  },
  {
    icon: Newspaper,
    title: "Weekly news digest",
    summary: "Every Monday at 9 AM, summarize the past week's most important news about a topic I choose, with sources.",
    preset: {
      name: "Weekly news digest",
      instructions: "Summarize the most important news of the past week about my topic (replace this with your topic), with a source link for each item.",
      frequency: { kind: "weekly", days: [1], time: "09:00" },
    },
  },
  {
    icon: Youtube,
    title: "Competitor watch",
    summary: "Every Friday, check what new videos a few YouTube channels I follow published this week and summarize them.",
    preset: {
      name: "Competitor watch",
      instructions: "Check what new videos these YouTube channels published this week (replace this with channel names) and summarize each one with its link.",
      frequency: { kind: "weekly", days: [5], time: "09:00" },
    },
  },
];

export default async function ScheduledTasksPage() {
  await requireUser("/dashboard/tasks");
  const [tasks, notebooks] = await Promise.all([listTasks(), notebookOptions()]);
  const running = tasks.some((t) => t.lastStatus === "running" || t.lastStatus === "queued");

  return (
    <main className="mx-auto max-w-7xl px-4 pt-8 pb-20 sm:px-6 sm:pt-10">
      <AutoRefresh when={running} />
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Scheduled tasks</h1>
          <p className="text-sm text-muted-foreground">AI agents that research and write into your notebooks on a schedule.</p>
        </div>
        <NewTaskButton notebooks={notebooks} size="lg" className="rounded-xl px-3" />
      </section>

      <TaskRunsNotice className="mt-6" />

      {tasks.length === 0 ? (
        <section className="relative mt-8 overflow-hidden rounded-3xl border border-dashed bg-muted/30 px-6 py-14 text-center sm:py-16">
          <BrandIcon className="relative mx-auto size-14 rounded-2xl shadow-xl shadow-brand/30">
            <CalendarClock className="size-7" />
          </BrandIcon>
          <h2 className="relative mt-6 text-xl font-semibold tracking-tight">Put your research on autopilot</h2>
          <p className="relative mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Tell the AI agent what to look for and when. It searches the web and YouTube, then writes what it finds into a notebook — every day, week or hour.
          </p>
          <ul className="relative mx-auto mt-8 grid max-w-3xl gap-3 text-left sm:grid-cols-3">
            {IDEAS.map(({ icon: Icon, title, summary, preset }) => (
              <li key={title}>
                <NewTaskButton
                  notebooks={notebooks}
                  preset={preset}
                  variant="ghost"
                  className="flex h-auto w-full flex-col items-start gap-2 rounded-xl bg-background/70 p-3 text-left whitespace-normal ring-1 ring-border hover:bg-background hover:ring-brand-accent/50"
                >
                  <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
                    <Icon className="size-4 text-brand-accent" />
                  </span>
                  <span className="text-sm font-medium">{title}</span>
                  <span className="line-clamp-3 text-xs font-normal text-muted-foreground">{summary}</span>
                </NewTaskButton>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section aria-label="Your scheduled tasks" className="mt-8 grid gap-4 md:grid-cols-2">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} notebooks={notebooks} />
          ))}
        </section>
      )}
    </main>
  );
}
