import "server-only";

import { and, eq, isNotNull } from "drizzle-orm";

import { backendConnections, db, notebookDirectory, scheduledTasks, shareDirectory, type BackendConnectionRow } from "@/db";
import { scheduleOnOwnJobs } from "@/lib/backend/schedules";
import { MOVE_STALE_MS, jobsFromEnv, ownDatabase, secretsOf, type BackendEnv } from "@/lib/data/store";
import { deleteSchedule } from "@/lib/scheduler/jobs";
import { CLOUDHIKE_ORIGIN, connectConfig, connectEnabled, redirectUri, seal, unseal } from "@/lib/backend/config";
import { CloudHikeError, openMcp, toEnvRecord, type McpSession } from "@/lib/backend/mcp";
import {
  DEFAULT_SERVICES,
  type BackendStatus,
  type DataLocation,
  type MoveStatus,
  type BackendSummary,
  type ServiceKey,
  type ServiceState,
  type ServiceStatus,
} from "@/lib/backend/types";

/**
 * A user's own backend on CloudHike.dev. Every function takes the acting user's
 * id; callers (route handlers, server actions) establish who the user is.
 */

const PROJECT_NAME = "Kai NoteBook";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Connecting                                                                 */
/* -------------------------------------------------------------------------- */

export function authorizeUrl(state: string) {
  const config = connectConfig();
  if (!config) throw new Error("CLOUDHIKE_CLIENT_ID and CLOUDHIKE_CLIENT_SECRET must be set.");
  const url = new URL(`${CLOUDHIKE_ORIGIN}/connect`);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("state", state);
  return url.toString();
}

/** Exchanges the callback code and stores the token. Keeps the user's project if they reconnect. */
export async function completeConnect(userId: string, code: string): Promise<Result> {
  const config = connectConfig();
  if (!config) return { ok: false, error: "CloudHike Connect isn't configured on this server." };

  let res: Response;
  try {
    res = await fetch(`${CLOUDHIKE_ORIGIN}/api/connect/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, redirect_uri: redirectUri(), client_id: config.clientId, client_secret: config.clientSecret }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { ok: false, error: "Couldn't reach CloudHike." };
  }
  const data = (await res.json().catch(() => null)) as { access_token?: string; error?: string } | null;
  if (!res.ok || !data?.access_token) {
    const reason = data?.error === "invalid_grant" ? "The sign-in link expired. Please connect again." : "CloudHike didn't accept the connection.";
    console.error("CloudHike token exchange failed", res.status, data?.error);
    return { ok: false, error: reason };
  }

  const accessToken = seal(data.access_token);
  await db
    .insert(backendConnections)
    .values({ userId, accessToken })
    .onConflictDoUpdate({ target: backendConnections.userId, set: { accessToken, connectedAt: new Date() } });
  return { ok: true };
}

/** Forgets a connection whose token stopped working, when no data depends on it. */
async function dropConnection(userId: string) {
  await db.delete(backendConnections).where(eq(backendConnections.userId, userId));
}

/**
 * Disconnects the user's own backend from this app. Their data stays in their
 * CloudHike project, but this app can no longer reach it: notebooks, files,
 * tasks and history disappear from the app. Schedules on their Jobs are
 * stopped so they don't keep calling us. (The user removes the app's access in
 * CloudHike → Settings → Connected apps.)
 */
export async function disconnect(userId: string) {
  const row = await connectionOf(userId);
  if (!row) return;
  const env = secretsOf(row.secrets);
  if (row.dataStatus === "own" && env?.DATABASE_URL) {
    try {
      const own = ownDatabase(env);
      await own.ready;
      const jobs = jobsFromEnv(env, userId);
      const tasks = await own.db
        .select({ id: scheduledTasks.id, scheduleId: scheduledTasks.jobsScheduleId })
        .from(scheduledTasks)
        .where(and(eq(scheduledTasks.userId, userId), isNotNull(scheduledTasks.jobsScheduleId)));
      for (const t of tasks) {
        if (jobs && t.scheduleId) await deleteSchedule(jobs, t.scheduleId).catch(() => {});
      }
      // Reconnecting later re-creates the schedules.
      await own.db.update(scheduledTasks).set({ jobsScheduleId: null, nextRunAt: null }).where(eq(scheduledTasks.userId, userId));
    } catch (err) {
      console.warn("Couldn't stop schedules on the user's backend", err instanceof Error ? err.message : err);
    }
  }
  await db.delete(shareDirectory).where(eq(shareDirectory.ownerId, userId));
  await db.delete(notebookDirectory).where(eq(notebookDirectory.ownerId, userId));
  await dropConnection(userId);
}

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

export async function connectionOf(userId: string) {
  const [row] = await db.select().from(backendConnections).where(eq(backendConnections.userId, userId)).limit(1);
  return row ?? null;
}

export async function backendSummary(userId: string): Promise<BackendSummary> {
  if (!connectEnabled()) return { configured: false, connected: false, hasProject: false, dataOnBackend: false, movePending: false };
  const row = await connectionOf(userId);
  return {
    configured: true,
    connected: !!row,
    hasProject: !!row?.projectId,
    dataOnBackend: row?.dataStatus === "own",
    movePending: !!row?.projectId && row.dataStatus === "platform",
  };
}

/**
 * Runs `fn` with an MCP session for the user. A revoked token removes the
 * connection, unless their data lives on their backend: then the stored keys
 * keep it working and they're asked to reconnect to manage it.
 */
export async function withMcp<T>(row: BackendConnectionRow, fn: (mcp: McpSession) => Promise<T>): Promise<T> {
  const token = unseal(row.accessToken);
  try {
    if (!token) throw new CloudHikeError("Please connect to CloudHike again.", "unauthorized");
    return await fn(await openMcp(token));
  } catch (err) {
    if (err instanceof CloudHikeError && err.kind === "unauthorized" && row.dataStatus !== "own") await dropConnection(row.userId);
    throw err;
  }
}

/** Reads the project's .env from CloudHike and stores it (encrypted). */
export async function refreshSecrets(row: BackendConnectionRow): Promise<BackendEnv> {
  if (!row.projectId) throw new CloudHikeError("Set up your backend first.", "tool");
  const env = toEnvRecord(await withMcp(row, (mcp) => mcp.call("get_environment", { projectId: row.projectId })));
  await db.update(backendConnections).set({ secrets: seal(JSON.stringify(env)) }).where(eq(backendConnections.userId, row.userId));
  return env;
}

/** The variable each service adds to the .env once it's ready. */
const ENV_OF: Partial<Record<ServiceKey, string>> = {
  postgres: "DATABASE_URL",
  storage: "S3_BUCKET",
  jobs: "JOBS_API_KEY",
  ai: "AI_API_KEY",
  email: "EMAIL_API_KEY",
};

export function moveStatusOf(row: BackendConnectionRow): MoveStatus {
  const location = dataLocation(row);
  return { location, progress: location === "moving" ? row.dataProgress : null, error: row.dataError };
}

async function attachSchedules(userId: string, env: BackendEnv) {
  const own = ownDatabase(env);
  await own.ready;
  await scheduleOnOwnJobs(userId, own.db, jobsFromEnv(env, userId));
}

function dataLocation(row: BackendConnectionRow): DataLocation {
  if (row.dataStatus === "moving") {
    const stale = !row.dataStatusAt || Date.now() - row.dataStatusAt.getTime() > MOVE_STALE_MS;
    return stale ? "failed" : "moving";
  }
  return row.dataStatus === "own" || row.dataStatus === "failed" ? row.dataStatus : "platform";
}

type RemoteService = { type: string; status: string; step?: string | null; error?: string | null };
type RemoteProject = { project?: { id: string; name: string }; services?: RemoteService[]; dashboard?: string };

const STATE_OF: Record<string, ServiceState> = {
  ready: "ready",
  pending: "provisioning",
  provisioning: "provisioning",
  updating: "provisioning",
  failed: "failed",
  sleeping: "sleeping",
  paused: "paused",
};

export async function backendStatus(userId: string): Promise<BackendStatus> {
  if (!connectEnabled()) return { configured: false };
  const row = await connectionOf(userId);
  if (!row) return { configured: true, connected: false, revoked: false };

  const browser: ServiceStatus = row.browserbaseApiKey
    ? { key: "browser", state: "ready", detail: null }
    : { key: "browser", state: "needs_action", detail: "Add your Browserbase API key" };

  const data = moveStatusOf(row);
  const base = { configured: true as const, connected: true as const, data, needsReconnect: false };

  if (!row.projectId) {
    return { ...base, project: null, services: [browser], error: null };
  }

  try {
    const remote = await withMcp(row, (mcp) => mcp.call<RemoteProject>("get_project", { projectId: row.projectId }));
    const byType = new Map((remote.services ?? []).map((s) => [s.type, s]));
    const keys: ServiceKey[] = ["ai", "postgres", "storage", "jobs", "email"];
    const services: ServiceStatus[] = keys.map((key) => {
      const s = byType.get(key);
      if (!s) return { key, state: key === "email" ? "needs_action" : "not_deployed", detail: key === "email" ? "Accept the email policy to turn on" : null };
      const state = STATE_OF[s.status] ?? "provisioning";
      return { key, state, detail: s.error || (state === "provisioning" ? s.step || null : null) };
    });
    // Keep the stored keys in step with the services that are ready.
    const env = secretsOf(row.secrets) ?? {};
    if (services.some((s) => s.state === "ready" && ENV_OF[s.key] && !env[ENV_OF[s.key]!])) {
      const fresh = await refreshSecrets(row).catch((err) => {
        console.warn("Couldn't read the backend's keys", err instanceof Error ? err.message : err);
        return null;
      });
      // Jobs came up after the notebooks moved: attach their schedules now.
      if (fresh && row.dataStatus === "own" && fresh.JOBS_API_KEY && !env.JOBS_API_KEY) {
        await attachSchedules(userId, fresh).catch((err) => console.warn("Couldn't attach schedules", err));
      }
    }
    const dashboardUrl = remote.dashboard ?? row.dashboardUrl;
    if (dashboardUrl !== row.dashboardUrl || (remote.project?.name && remote.project.name !== row.projectName)) {
      await db
        .update(backendConnections)
        .set({ dashboardUrl, projectName: remote.project?.name ?? row.projectName })
        .where(eq(backendConnections.userId, userId));
    }
    return {
      ...base,
      project: { id: row.projectId, name: remote.project?.name ?? row.projectName ?? PROJECT_NAME, dashboardUrl },
      services: [...services, browser],
      error: null,
    };
  } catch (err) {
    if (err instanceof CloudHikeError && err.kind === "unauthorized") {
      if (row.dataStatus !== "own") return { configured: true, connected: false, revoked: true };
      return {
        ...base,
        needsReconnect: true,
        project: { id: row.projectId, name: row.projectName ?? PROJECT_NAME, dashboardUrl: row.dashboardUrl },
        services: [browser],
        error: "CloudHike access was removed. Your notebooks still work; reconnect to manage your backend.",
      };
    }
    return {
      ...base,
      project: { id: row.projectId, name: row.projectName ?? PROJECT_NAME, dashboardUrl: row.dashboardUrl },
      services: [browser],
      error: err instanceof Error ? err.message : "Couldn't load your backend's status.",
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Provisioning                                                               */
/* -------------------------------------------------------------------------- */

const idOf = (r: unknown): { id: string; name?: string } | null => {
  const o = r as { id?: string; name?: string; project?: { id?: string; name?: string } } | null;
  const p = o?.project ?? o;
  return p?.id ? { id: p.id, name: p.name } : null;
};

/**
 * Creates (or reuses) the app's project in the user's workspace and deploys the
 * services it needs. Services take a little while; `backendStatus` reports progress.
 */
export async function setupBackend(userId: string): Promise<Result> {
  const row = await connectionOf(userId);
  if (!row) return { ok: false, error: "Connect to CloudHike first." };
  try {
    await withMcp(row, async (mcp) => {
      let project: { id: string; name?: string } | null = row.projectId ? { id: row.projectId, name: row.projectName ?? PROJECT_NAME } : null;
      if (!project) {
        const list = await mcp.call<{ projects?: { id: string; name: string }[] }>("list_projects");
        const existing = list.projects?.find((p) => p.name === PROJECT_NAME);
        project = existing ?? idOf(await mcp.call("create_project", { name: PROJECT_NAME })) ?? null;
        if (!project) throw new CloudHikeError("CloudHike didn't return the new project.", "tool");
        await db
          .update(backendConnections)
          .set({ projectId: project.id, projectName: project.name ?? PROJECT_NAME })
          .where(eq(backendConnections.userId, userId));
      }
      await mcp.call("deploy_services", { projectId: project.id, types: [...DEFAULT_SERVICES] });
    });
      return { ok: true };
  } catch (err) {
    console.error("setupBackend failed", err);
    return { ok: false, error: friendly(err, "Couldn't set up your backend.") };
  }
}

/** Turns on Email. Only called after the user agreed to CloudHike's email policy in the dialog. */
export async function enableEmail(userId: string): Promise<Result> {
  const row = await connectionOf(userId);
  if (!row?.projectId) return { ok: false, error: "Set up your backend first." };
  try {
    await withMcp(row, (mcp) => mcp.call("deploy_services", { projectId: row.projectId, types: ["email"], acceptEmailPolicy: true }));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendly(err, "Couldn't turn on email.") };
  }
}

function friendly(err: unknown, fallback: string) {
  if (err instanceof CloudHikeError) return err.kind === "tool" ? `${fallback} ${err.message}` : err.message;
  return fallback;
}

/* -------------------------------------------------------------------------- */
/* Browserbase                                                                */
/* -------------------------------------------------------------------------- */

export async function saveBrowserbaseKey(userId: string, apiKey: string | null, projectId: string | null): Promise<Result> {
  const row = await connectionOf(userId);
  if (!row) return { ok: false, error: "Connect to CloudHike first." };
  if (apiKey) {
    try {
      const { default: Browserbase } = await import("@browserbasehq/sdk");
      await new Browserbase({ apiKey }).projects.list();
    } catch {
      return { ok: false, error: "Browserbase didn't accept this API key. Copy it again from Browserbase → Settings." };
    }
  }
  await db
    .update(backendConnections)
    .set({ browserbaseApiKey: apiKey ? seal(apiKey) : null, browserbaseProjectId: apiKey ? projectId : null })
    .where(eq(backendConnections.userId, userId));
  return { ok: true };
}

/** The user's own Browserbase credentials, or null to use the platform's. */
export async function userBrowserbase(userId: string): Promise<{ apiKey: string; projectId?: string } | null> {
  const row = await connectionOf(userId);
  const apiKey = row?.browserbaseApiKey ? unseal(row.browserbaseApiKey) : null;
  return apiKey ? { apiKey, projectId: row?.browserbaseProjectId || undefined } : null;
}

/* -------------------------------------------------------------------------- */
/* The user's AI keys                                                         */
/* -------------------------------------------------------------------------- */

/**
 * The AI gateway key from the user's own CloudHike project, so their agent
 * runs on their credits. Null when not connected or AI isn't ready yet.
 */
export async function userAiEnv(userId: string): Promise<{ baseURL: string; apiKey: string } | null> {
  if (!connectEnabled()) return null;
  try {
    const row = await connectionOf(userId);
    const env = secretsOf(row?.secrets ?? null);
    return env?.AI_BASE_URL && env.AI_API_KEY ? { baseURL: env.AI_BASE_URL, apiKey: env.AI_API_KEY } : null;
  } catch (err) {
    console.warn("Couldn't read the user's CloudHike AI keys", err instanceof Error ? err.message : err);
    return null;
  }
}
