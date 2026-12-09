import { NextResponse, type NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";

import { scheduledTasks, taskRuns } from "@/db";
import { jobsCredsForOwner } from "@/lib/data/jobs-owner";
import { platformStore, storeFor } from "@/lib/data/store";
import { verifyJobsSignature, type JobsRun } from "@/lib/scheduler/jobs";

export const runtime = "nodejs";

/**
 * CloudHike Jobs posts every finished run here. Successful runs were already
 * recorded by the execute endpoint; this catches the ones that never finished
 * there (timed out, or our URL could not be reached) so the history shows them.
 */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  const owner = request.nextUrl.searchParams.get("owner") ?? undefined;
  if (!verifyJobsSignature(await jobsCredsForOwner(owner), raw, request.headers.get("x-cloudhike-signature"))) {
    return NextResponse.json({ error: "Bad signature." }, { status: 401 });
  }
  let run: JobsRun;
  try {
    run = JSON.parse(raw) as JobsRun;
  } catch {
    return NextResponse.json({ error: "Invalid body." }, { status: 400 });
  }
  if (!run?.id || (run.status !== "failed" && run.status !== "cancelled")) return NextResponse.json({ ok: true });

  // The runs live on the same backend as the Jobs service that reported them.
  let db;
  try {
    db = owner ? (await storeFor(owner)).db : platformStore("").db;
  } catch {
    return NextResponse.json({ error: "Backend unavailable." }, { status: 503 });
  }

  const error = run.status === "cancelled" ? "The run was cancelled." : run.error || "The run failed before it finished.";
  const [updated] = await db
    .update(taskRuns)
    .set({ status: "failed", error, finishedAt: new Date() })
    .where(and(eq(taskRuns.jobsRunId, run.id), inArray(taskRuns.status, ["queued", "running"])))
    .returning({ id: taskRuns.id, taskId: taskRuns.taskId });
  if (updated) {
    await db.update(scheduledTasks).set({ lastStatus: "failed" }).where(eq(scheduledTasks.id, updated.taskId));
    return NextResponse.json({ ok: true });
  }

  // A scheduled run that never reached the execute endpoint has no row yet: record it.
  if (run.scheduleId) {
    const [task] = await db
      .select({ id: scheduledTasks.id, userId: scheduledTasks.userId })
      .from(scheduledTasks)
      .where(eq(scheduledTasks.jobsScheduleId, run.scheduleId))
      .limit(1);
    if (task) {
      const now = new Date();
      await db
        .insert(taskRuns)
        .values({ taskId: task.id, userId: task.userId, jobsRunId: run.id, trigger: "schedule", status: "failed", error, finishedAt: now })
        .onConflictDoNothing({ target: taskRuns.jobsRunId });
      await db.update(scheduledTasks).set({ lastStatus: "failed", lastRunAt: now }).where(eq(scheduledTasks.id, task.id));
    }
  }
  return NextResponse.json({ ok: true });
}
