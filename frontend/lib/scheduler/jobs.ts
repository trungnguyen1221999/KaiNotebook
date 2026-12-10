import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * CloudHike Jobs: recurring schedules and one-off runs that call this app's
 * `/api/scheduled/execute` endpoint in the background. Every request Jobs
 * sends is signed with the Jobs API key; see `verifyJobsSignature`.
 * Docs: https://cloudhike.dev/docs/md/jobs
 *
 * Every call takes `JobsCreds`: the platform's Jobs service (from .env), or the
 * one on a user's own CloudHike backend (see lib/data/store.ts). Runs carry
 * `?owner=<userId>` for user backends so the endpoint knows which key signed them.
 */

export type JobsCreds = { url: string; key: string; ownerId: string | null };

/** The platform's Jobs service, or null when it isn't configured. */
export function platformJobs(): JobsCreds | null {
  const url = process.env.JOBS_API_URL?.trim();
  const key = process.env.JOBS_API_KEY?.trim();
  return url && key ? { url: url.replace(/\/+$/, ""), key, ownerId: null } : null;
}

/** Longest a run may take on the Free plan; runs are cut off after this. */
export const RUN_TIMEOUT_SECONDS = 300;


/**
 * The public address Jobs calls. Jobs refuses localhost and private networks,
 * so in development set `JOBS_TARGET_URL` to a tunnel (e.g. ngrok) to this app.
 */
export function publicBaseUrl(): string | null {
  const raw = (process.env.JOBS_TARGET_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (!raw) return null;
  try {
    const { hostname, protocol } = new URL(raw);
    if (protocol !== "https:" && protocol !== "http:") return null;
    const host = hostname.toLowerCase();
    const isPrivate =
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".localhost") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === "0.0.0.0" ||
      host === "[::1]";
    return isPrivate ? null : raw;
  } catch {
    return null;
  }
}

/** Why scheduling can't work with these Jobs credentials, or null when it can. */
export function schedulingProblem(creds: JobsCreds | null): string | null {
  if (!creds) {
    return "Background jobs are not set up. Add JOBS_API_URL and JOBS_API_KEY to your .env file, or deploy Jobs on your CloudHike backend.";
  }
  if (!publicBaseUrl()) {
    return "Scheduled runs need a public URL for this app (CloudHike can't reach localhost). Set JOBS_TARGET_URL to your deployed URL or a tunnel such as ngrok.";
  }
  return null;
}

export class JobsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function jobs<T>(creds: JobsCreds, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${creds.url}${path}`, {
    method: init.method ?? "GET",
    headers: { "content-type": "application/json", "x-api-key": creds.key },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const body = (data && typeof data === "object" ? data : {}) as { error?: unknown; message?: unknown };
    const message =
      typeof body.error === "string" ? body.error : typeof body.message === "string" ? body.message : `CloudHike Jobs answered ${res.status}.`;
    throw new JobsError(message, res.status);
  }
  return data as T;
}

export type JobsSchedule = {
  id: string;
  name: string;
  cron: string;
  timezone: string;
  enabled: boolean;
  nextRunAt?: string | null;
  lastRunAt?: string | null;
  lastError?: string | null;
};

export type JobsRun = {
  id: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  scheduleId?: string | null;
  error?: string | null;
  response?: { status: number; body: unknown } | null;
};

/** The request each run makes: POST our execute endpoint with the task id. */
function target(creds: JobsCreds, body: Record<string, unknown>) {
  const base = publicBaseUrl()!;
  const owner = creds.ownerId ? `?owner=${encodeURIComponent(creds.ownerId)}` : "";
  return {
    url: `${base}/api/scheduled/execute${owner}`,
    method: "POST",
    body,
    timeoutSeconds: RUN_TIMEOUT_SECONDS,
    // An agent run writes to a notebook: never repeat it automatically.
    retries: 0,
    callbackUrl: `${base}/api/scheduled/callback${owner}`,
  };
}

export function createSchedule(creds: JobsCreds, input: { taskId: string; name: string; cron: string; timezone: string; enabled?: boolean }) {
  return jobs<JobsSchedule>(creds, "/schedules", {
    method: "POST",
    body: {
      name: input.name.slice(0, 100),
      cron: input.cron,
      timezone: input.timezone,
      enabled: input.enabled ?? true,
      ...target(creds, { taskId: input.taskId }),
    },
  });
}

export function updateSchedule(creds: JobsCreds, id: string, patch: Partial<{ name: string; cron: string; timezone: string; enabled: boolean }>) {
  return jobs<JobsSchedule>(creds, `/schedules/${encodeURIComponent(id)}`, { method: "PATCH", body: patch });
}

export async function deleteSchedule(creds: JobsCreds, id: string) {
  try {
    await jobs<unknown>(creds, `/schedules/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (err) {
    // Already gone is fine.
    if (!(err instanceof JobsError && err.status === 404)) throw err;
  }
}

export function getSchedule(creds: JobsCreds, id: string) {
  return jobs<JobsSchedule>(creds, `/schedules/${encodeURIComponent(id)}`);
}

export async function listSchedules(creds: JobsCreds): Promise<JobsSchedule[]> {
  const data = await jobs<JobsSchedule[] | { schedules?: JobsSchedule[]; data?: JobsSchedule[] }>(creds, "/schedules");
  return Array.isArray(data) ? data : (data.schedules ?? data.data ?? []);
}

/** Starts one run now ("Run now"); `runId` is our task_runs row waiting for it. */
export function startRun(creds: JobsCreds, input: { taskId: string; runId: string }) {
  return jobs<JobsRun>(creds, "/runs", { method: "POST", body: target(creds, { taskId: input.taskId, runId: input.runId }) });
}

/** Checks `x-cloudhike-signature` (`t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<body>">`) and refuses old timestamps. */
export function verifyJobsSignature(creds: JobsCreds | null, body: string, header: string | null): boolean {
  const key = creds?.key;
  if (!key || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300 || !parts.v1) return false;
  const expected = createHmac("sha256", key).update(`${t}.${body}`).digest("hex");
  return expected.length === parts.v1.length && timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}
