import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { jobsCredsForOwner } from "@/lib/data/jobs-owner";
import { executeTaskRun } from "@/lib/scheduler/execute";
import { verifyJobsSignature } from "@/lib/scheduler/jobs";

export const runtime = "nodejs";
export const maxDuration = 300;

const bodySchema = z.object({ taskId: z.uuid(), runId: z.uuid().optional() });

/**
 * Called by CloudHike Jobs when a scheduled task comes due (or for "Run now").
 * Only signed requests are accepted: by the platform's Jobs key, or for
 * `?owner=<userId>` by the Jobs key of that user's own backend. Answers once
 * the run is finished, so the job's status reflects the run.
 */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  const owner = request.nextUrl.searchParams.get("owner") ?? undefined;
  const creds = await jobsCredsForOwner(owner);
  if (!verifyJobsSignature(creds, raw, request.headers.get("x-cloudhike-signature"))) {
    return NextResponse.json({ error: "Bad signature." }, { status: 401 });
  }
  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    // Handled below.
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid body." }, { status: 400 });

  const result = await executeTaskRun({
    ownerId: owner,
    taskId: parsed.data.taskId,
    runId: parsed.data.runId,
    jobsRunId: request.headers.get("x-cloudhike-run-id") ?? undefined,
    trigger: parsed.data.runId ? "manual" : "schedule",
  });
  // A failed agent run is still a handled request: answer 200 so Jobs doesn't retry it, and report the outcome.
  return NextResponse.json(result);
}
