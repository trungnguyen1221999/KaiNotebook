import "server-only";

import { and, count, eq, inArray, lt, or } from "drizzle-orm";

import {
  backendConnections,
  db as platformDb,
  notebookDirectory,
  notebookShares,
  notebooks,
  pageElements,
  pages,
  scheduledTasks,
  shareDirectory,
  taskRuns,
  users,
  type Db,
} from "@/db";
import { scheduleOnOwnJobs } from "@/lib/backend/schedules";
import { connectionOf, refreshSecrets, withMcp } from "@/lib/backend/service";
import { MOVE_STALE_MS, jobsFromEnv, ownDatabase } from "@/lib/data/store";
import { deleteSchedule, platformJobs, type JobsCreds } from "@/lib/scheduler/jobs";
import { bucketFromEnv, copyObject, deleteObjects, listKeys, type Bucket } from "@/lib/storage/s3";

/**
 * Moves a user's data from the platform to their own CloudHike backend:
 * notebooks, pages, elements, shares, scheduled tasks, run history and
 * uploaded files. Schedules are re-created on their own Jobs service.
 *
 * 1. Claim the move (`data_status = "moving"`): writes to their data are refused meanwhile.
 * 2. In parallel: apply the schema to their database, read their rows and list their files.
 * 3. In parallel: copy the rows (then check the counts) and copy the files.
 * 4. Re-create schedules (if their Jobs is ready; otherwise once it is), list the
 *    notebooks in the platform directory, and cut over (`"own"`).
 * 5. After the cut-over, remove the platform copies.
 *
 * Until the cut-over the platform copy is untouched, so a failed move loses
 * nothing: the status becomes "failed" and it can simply run again (copies are
 * idempotent). Notebooks already on their backend from an earlier connection are kept.
 */

type Result = { ok: true } | { ok: false; error: string };

const CHUNK = 500;
/** Files copied at the same time. */
const FILE_CONCURRENCY = 12;

function chunks<T>(rows: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/** Runs `fn` over items with limited concurrency. */
async function eachLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

async function setStatus(userId: string, dataStatus: string, dataError: string | null = null) {
  await platformDb
    .update(backendConnections)
    .set({ dataStatus, dataError, dataProgress: null, dataStatusAt: new Date() })
    .where(eq(backendConnections.userId, userId));
}

/** Reports what the move is doing; also keeps it from looking stale. Never fails the move. */
function progress(userId: string, text: string) {
  return platformDb
    .update(backendConnections)
    .set({ dataProgress: text, dataStatusAt: new Date() })
    .where(and(eq(backendConnections.userId, userId), eq(backendConnections.dataStatus, "moving")))
    .catch(() => {});
}

/** Claims the move; false when one is already running (or the data has already moved). */
async function claim(userId: string) {
  const [row] = await platformDb
    .update(backendConnections)
    .set({ dataStatus: "moving", dataError: null, dataProgress: "Getting your backend ready", dataStatusAt: new Date() })
    .where(
      and(
        eq(backendConnections.userId, userId),
        or(
          inArray(backendConnections.dataStatus, ["platform", "failed"]),
          and(eq(backendConnections.dataStatus, "moving"), lt(backendConnections.dataStatusAt, new Date(Date.now() - MOVE_STALE_MS))),
        ),
      ),
    )
    .returning({ userId: backendConnections.userId });
  return !!row;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function moveDataToOwnBackend(userId: string): Promise<Result> {
  const row = await connectionOf(userId);
  if (!row?.projectId) return { ok: false, error: "Set up your backend first." };
  if (row.dataStatus === "own") return { ok: true };
  if (!(await claim(userId))) return { ok: false, error: "Your notebooks are already being moved." };

  let created: string[] = [];
  let ownJobs: JobsCreds | null = null;
  try {
    const env = await refreshSecrets(row);
    const bucket = bucketFromEnv(env);
    if (!env.DATABASE_URL || !bucket) throw new Error("Your database and storage need to be ready before notebooks can move.");
    ownJobs = jobsFromEnv(env, userId);
    const platformFiles = bucketFromEnv(process.env as Record<string, string>);

    // Independent: set up their database, read what to copy, list the files.
    const own = ownDatabase(env);
    const [, snapshot, fileKeys] = await Promise.all([
      own.ready,
      readPlatformRows(userId),
      platformFiles ? listFiles(userId, platformFiles) : Promise.resolve([] as string[]),
    ]);

    void progress(userId, `Copying ${plural(snapshot.notebooks.length, "notebook")}${fileKeys.length ? ` and ${plural(fileKeys.length, "file")}` : ""}`);
    let copiedFiles = 0;
    await Promise.all([
      writeRows(userId, own.db, snapshot),
      platformFiles &&
        eachLimit(fileKeys, FILE_CONCURRENCY, async (key) => {
          await copyObject(platformFiles, bucket, key);
          // Report every few files, not every one.
          if (++copiedFiles % 10 === 0 && copiedFiles < fileKeys.length) void progress(userId, `Copying files (${copiedFiles} of ${fileKeys.length})`);
        }),
    ]);

    void progress(userId, "Finishing up");
    const [scheduled] = await Promise.all([scheduleOnOwnJobs(userId, own.db, ownJobs), registerDirectory(userId, own.db)]);
    created = scheduled;

    // Cut over: from here on everything reads and writes their backend.
    await setStatus(userId, "own");

    // The move already counts as done (the dialog shows it); this only tidies the platform.
    await cleanUpPlatform(userId, snapshot.tasks, platformFiles, fileKeys);
    return { ok: true };
  } catch (err) {
    console.error("Moving data to the user's backend failed", err);
    // Don't leave schedules on their Jobs pointing at a move that didn't happen.
    if (ownJobs) for (const id of created) await deleteSchedule(ownJobs, id).catch(() => {});
    const message = err instanceof Error ? err.message : "The move stopped unexpectedly.";
    await setStatus(userId, "failed", `Your notebooks are still here and nothing was lost. ${message}`.slice(0, 500));
    return { ok: false, error: "Couldn't move your notebooks. Nothing was lost; you can try again." };
  }
}

const g = globalThis as typeof globalThis & { __moveWaiters?: Set<string> };
const waiting = (g.__moveWaiters ??= new Set());

/**
 * Makes sure a user's pending move gets done: waits (on the server) for their
 * database and storage, then moves. Safe to call on every dashboard load: one
 * waiter per user per server, and the move itself is claimed in the database.
 */
export function ensureMoveStarted(userId: string) {
  if (waiting.has(userId)) return Promise.resolve();
  waiting.add(userId);
  return moveWhenReady(userId)
    .catch((err) => console.error("Starting the move failed", err))
    .finally(() => waiting.delete(userId));
}

/**
 * Waits for the database and storage to be ready, then moves. Runs on the
 * server, so the move starts even if the dialog is closed.
 */
async function moveWhenReady(userId: string, { timeoutMs = 15 * 60_000, everyMs = 3_000 } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const row = await connectionOf(userId);
    if (!row?.projectId || row.dataStatus !== "platform") return;
    try {
      const project = await withMcp(row, (mcp) =>
        mcp.call<{ services?: { type: string; status: string }[] }>("get_project", { projectId: row.projectId }),
      );
      const state = (t: string) => project.services?.find((s) => s.type === t)?.status;
      if (state("postgres") === "failed" || state("storage") === "failed") return;
      if (state("postgres") === "ready" && state("storage") === "ready") {
        await moveDataToOwnBackend(userId);
        return;
      }
    } catch (err) {
      console.warn("Waiting for the user's backend", err instanceof Error ? err.message : err);
    }
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

/* -------------------------------------------------------------------------- */
/* Rows                                                                       */
/* -------------------------------------------------------------------------- */

async function readPlatformRows(userId: string) {
  const [[user], nbs, tasks, runs] = await Promise.all([
    platformDb.select().from(users).where(eq(users.id, userId)).limit(1),
    platformDb.select().from(notebooks).where(eq(notebooks.userId, userId)),
    platformDb.select().from(scheduledTasks).where(eq(scheduledTasks.userId, userId)),
    platformDb.select().from(taskRuns).where(eq(taskRuns.userId, userId)),
  ]);
  if (!user) throw new Error("Your account wasn't found.");

  const ids = nbs.map((n) => n.id);
  const [pageRows, shareRows] = await Promise.all([
    Promise.all(chunks(ids).map((c) => platformDb.select().from(pages).where(inArray(pages.notebookId, c)))).then((r) => r.flat()),
    Promise.all(chunks(ids).map((c) => platformDb.select().from(notebookShares).where(inArray(notebookShares.notebookId, c)))).then((r) =>
      r.flat(),
    ),
  ]);
  const elementRows = (
    await Promise.all(chunks(pageRows.map((p) => p.id)).map((c) => platformDb.select().from(pageElements).where(inArray(pageElements.pageId, c))))
  ).flat();

  return { user, notebooks: nbs, pages: pageRows, elements: elementRows, shares: shareRows, tasks, runs };
}

type Snapshot = Awaited<ReturnType<typeof readPlatformRows>>;

async function writeRows(userId: string, target: Db, s: Snapshot) {
  const ids = s.notebooks.map((n) => n.id);
  const pageIds = s.pages.map((p) => p.id);

  await target.transaction(async (tx) => {
    // Their profile, so the rows below can reference it.
    await tx
      .insert(users)
      .values({ ...s.user, browserContextId: null })
      .onConflictDoUpdate({ target: users.id, set: { name: s.user.name, email: s.user.email, image: s.user.image } });

    // Replace anything left from an earlier attempt for these ids; keep their other notebooks.
    for (const c of chunks(ids)) await tx.delete(notebooks).where(inArray(notebooks.id, c));
    for (const c of chunks(s.tasks.map((t) => t.id))) await tx.delete(scheduledTasks).where(inArray(scheduledTasks.id, c));

    for (const c of chunks(s.notebooks)) await tx.insert(notebooks).values(c);
    for (const c of chunks(s.pages)) await tx.insert(pages).values(c);
    for (const c of chunks(s.elements)) await tx.insert(pageElements).values(c);
    // Only the owner exists on their backend: other inviters become unknown.
    for (const c of chunks(s.shares)) await tx.insert(notebookShares).values(c.map((r) => ({ ...r, invitedBy: r.invitedBy === userId ? userId : null })));
    // Schedules are re-created on their own Jobs.
    for (const c of chunks(s.tasks)) await tx.insert(scheduledTasks).values(c.map((t) => ({ ...t, jobsScheduleId: null })));
    for (const c of chunks(s.runs)) await tx.insert(taskRuns).values(c);

    // Check nothing went missing before the platform copy is removed.
    const counted = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
    const [n, p, e] = await Promise.all([
      ids.length ? counted(tx.select({ n: count() }).from(notebooks).where(inArray(notebooks.id, ids))) : 0,
      pageIds.length ? counted(tx.select({ n: count() }).from(pages).where(inArray(pages.id, pageIds))) : 0,
      pageIds.length ? counted(tx.select({ n: count() }).from(pageElements).where(inArray(pageElements.pageId, pageIds))) : 0,
    ]);
    if (n !== s.notebooks.length || p !== s.pages.length || e !== s.elements.length) {
      throw new Error("The copy didn't match the original, so the move was stopped.");
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Files and the directory                                                    */
/* -------------------------------------------------------------------------- */

const filePrefixes = (userId: string) => [`covers/${userId}/`, `notebooks/${userId}/`];

async function listFiles(userId: string, bucket: Bucket) {
  return (await Promise.all(filePrefixes(userId).map((p) => listKeys(bucket, p)))).flat();
}

/** Lists every notebook (and share) on their backend in the platform's directory. */
async function registerDirectory(userId: string, target: Db) {
  const ids = (await target.select({ id: notebooks.id }).from(notebooks).where(eq(notebooks.userId, userId))).map((n) => n.id);
  const shares = (
    await Promise.all(
      chunks(ids).map((c) =>
        target.select({ notebookId: notebookShares.notebookId, email: notebookShares.email }).from(notebookShares).where(inArray(notebookShares.notebookId, c)),
      ),
    )
  ).flat();
  await Promise.all([
    ...chunks(ids).map((c) =>
      platformDb.insert(notebookDirectory).values(c.map((notebookId) => ({ notebookId, ownerId: userId }))).onConflictDoNothing(),
    ),
    ...chunks(shares).map((c) => platformDb.insert(shareDirectory).values(c.map((r) => ({ ...r, ownerId: userId }))).onConflictDoNothing()),
  ]);
}

/* -------------------------------------------------------------------------- */
/* Clean up                                                                   */
/* -------------------------------------------------------------------------- */

/** Removes the platform copies once the move is done. Best effort: leftovers are never read again. */
async function cleanUpPlatform(userId: string, tasks: Snapshot["tasks"], bucket: Bucket | null, fileKeys: string[]) {
  const jobs = platformJobs();
  const scheduleIds = tasks.map((t) => t.jobsScheduleId).filter((id): id is string => !!id);
  await Promise.all([
    jobs ? Promise.all(scheduleIds.map((id) => deleteSchedule(jobs, id).catch((err) => console.warn("Couldn't delete a platform schedule", err)))) : null,
    (async () => {
      await platformDb.delete(scheduledTasks).where(eq(scheduledTasks.userId, userId));
      await platformDb.delete(notebooks).where(eq(notebooks.userId, userId));
    })().catch((err) => console.warn("Couldn't remove platform copies of moved notebooks", err)),
    bucket && fileKeys.length
      ? deleteObjects(bucket, fileKeys).catch((err) => console.warn("Couldn't remove platform copies of moved files", err))
      : null,
  ]);
}
