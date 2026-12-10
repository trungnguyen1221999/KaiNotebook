import "server-only";

import { eq } from "drizzle-orm";

import { scheduledTasks, type Db } from "@/db";
import { createSchedule, schedulingProblem, type JobsCreds } from "@/lib/scheduler/jobs";

/**
 * Gives every enabled task on a user's own backend that has no schedule one on
 * their own Jobs service. Runs during the move, and again once Jobs becomes
 * ready (the move doesn't wait for it). Returns the ids of schedules it created.
 */
export async function scheduleOnOwnJobs(userId: string, db: Db, jobs: JobsCreds | null): Promise<string[]> {
  const created: string[] = [];
  const tasks = await db.select().from(scheduledTasks).where(eq(scheduledTasks.userId, userId));
  const pending = tasks.filter((t) => t.enabled && !t.jobsScheduleId);
  if (!pending.length) return created;

  const problem = jobs ? schedulingProblem(jobs) : "Waiting for background jobs on your backend to be ready.";
  await Promise.all(
    pending.map(async (t) => {
      if (problem || !jobs) {
        await db.update(scheduledTasks).set({ lastError: problem, nextRunAt: null }).where(eq(scheduledTasks.id, t.id));
        return;
      }
      try {
        const s = await createSchedule(jobs, { taskId: t.id, name: t.name, cron: t.cron, timezone: t.timezone });
        created.push(s.id);
        await db
          .update(scheduledTasks)
          .set({ jobsScheduleId: s.id, nextRunAt: s.nextRunAt ? new Date(s.nextRunAt) : null, lastError: null })
          .where(eq(scheduledTasks.id, t.id));
      } catch (err) {
        const message = err instanceof Error ? err.message : "CloudHike Jobs refused the schedule.";
        await db.update(scheduledTasks).set({ lastError: message, nextRunAt: null }).where(eq(scheduledTasks.id, t.id));
      }
    }),
  );
  return created;
}
