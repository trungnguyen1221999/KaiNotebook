"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { db as platformDb, notebookShares, notebooks, users, type NotebookRow, type User } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { DataMovingError, syncShareDirectory, type Store } from "@/lib/data/store";
import { appUrl, sendEmail, type SendResult } from "@/lib/email/client";
import { notebookInviteEmail } from "@/lib/email/templates/notebook-invite";
import { notificationsOf } from "@/lib/settings/preferences";
import { notebookAccess } from "@/lib/notebooks/access";
import { LINK_ACCESS, SHARE_ROLES, type ShareSettings } from "@/lib/notebooks/sharing";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * Only the owner manages who has access. Shares are stored with the notebook
 * (on the owner's backend); profiles come from the platform's users table.
 */
async function ownedNotebook(
  notebookId: string,
  mode: "read" | "write" = "write",
): Promise<{ error: string } | { user: User; row: NotebookRow; store: Store }> {
  const user = await requireUser();
  let access: Awaited<ReturnType<typeof notebookAccess>>;
  try {
    access = await notebookAccess(user, notebookId, mode);
  } catch (err) {
    if (err instanceof DataMovingError) return { error: err.message };
    throw err;
  }
  if (!access) return { error: "Notebook not found." };
  if (access.role !== "owner") return { error: "Only the notebook's owner can change who has access." };
  return { user, row: access.row, store: access.store };
}

export async function getShareSettings(notebookId: string): Promise<Result<{ settings: ShareSettings }>> {
  const owned = await ownedNotebook(notebookId, "read");
  if ("error" in owned) return { ok: false, error: owned.error };
  const { user, row, store } = owned;

  try {
    const shares = await store.db
      .select({ email: notebookShares.email, role: notebookShares.role })
      .from(notebookShares)
      .where(eq(notebookShares.notebookId, row.id))
      .orderBy(asc(notebookShares.createdAt));

    const profiles = shares.length
      ? await platformDb
          .select({ email: users.email, name: users.name, image: users.image })
          .from(users)
          .where(inArray(users.email, shares.map((s) => s.email)))
      : [];
    const byEmail = new Map(profiles.map((p) => [p.email, p]));

    return {
      ok: true,
      settings: {
        linkAccess: (LINK_ACCESS as readonly string[]).includes(row.linkAccess) ? (row.linkAccess as ShareSettings["linkAccess"]) : "restricted",
        owner: { email: user.email, name: user.name, image: user.image },
        people: shares.map((s) => ({
          email: s.email,
          role: s.role === "edit" ? "edit" : "view",
          name: byEmail.get(s.email)?.name ?? null,
          image: byEmail.get(s.email)?.image ?? null,
        })),
      },
    };
  } catch (err) {
    console.error("getShareSettings failed", err);
    return { ok: false, error: "Couldn't load sharing settings." };
  }
}

const inviteSchema = z.object({
  notebookId: z.uuid(),
  emails: z.array(z.email("Enter a valid email address.").max(254)).min(1, "Enter an email address.").max(20, "Invite up to 20 people at a time."),
  role: z.enum(SHARE_ROLES),
  /** Email newly invited people. */
  notify: z.boolean().default(true),
  /** Optional note included in the email. */
  message: z.string().trim().max(500, "Keep the message under 500 characters.").optional(),
});

/** How the invite emails went, for the dialog's toast. */
export type InviteEmailReport = { sent: number; failed: number; error?: string };

/**
 * Gives people access by email. Re-inviting someone updates their role.
 * People who are new to the notebook get an invite email (when `notify`).
 */
export async function shareNotebook(
  input: z.input<typeof inviteSchema>,
): Promise<Result<{ added: number; email: InviteEmailReport | null }>> {
  const parsed = inviteSchema.safeParse({ ...input, emails: input.emails.map((e) => e.trim().toLowerCase()).filter(Boolean) });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the email addresses." };

  const owned = await ownedNotebook(parsed.data.notebookId);
  if ("error" in owned) return { ok: false, error: owned.error };
  const { user, row, store } = owned;

  const emails = [...new Set(parsed.data.emails)].filter((e) => e !== user.email.toLowerCase());
  if (!emails.length) return { ok: false, error: "You already own this notebook." };

  let newcomers: string[];
  try {
    const existing = await store.db
      .select({ email: notebookShares.email })
      .from(notebookShares)
      .where(and(eq(notebookShares.notebookId, row.id), inArray(notebookShares.email, emails)));
    const had = new Set(existing.map((e) => e.email));
    newcomers = emails.filter((e) => !had.has(e));

    await store.db
      .insert(notebookShares)
      .values(emails.map((email) => ({ notebookId: row.id, email, role: parsed.data.role, invitedBy: user.id })))
      .onConflictDoUpdate({
        target: [notebookShares.notebookId, notebookShares.email],
        set: { role: parsed.data.role, updatedAt: new Date() },
      });
    await syncShareDirectory(store, row.id, emails, true);
  } catch (err) {
    console.error("shareNotebook failed", err);
    return { ok: false, error: "Couldn't share the notebook. Please try again." };
  }

  // Access is granted either way; email is best effort.
  const email = parsed.data.notify && newcomers.length
    ? await sendInvites({ to: newcomers, inviter: user, row, role: parsed.data.role, message: parsed.data.message, via: store.email })
    : null;
  return { ok: true, added: emails.length, email };
}

/** One email per person (each link is theirs), sent in order to stay inside rate limits. */
async function sendInvites({
  to,
  inviter,
  row,
  role,
  message,
  via,
}: {
  to: string[];
  inviter: User;
  row: NotebookRow;
  role: (typeof SHARE_ROLES)[number];
  message?: string;
  /** The owner's own email service, when their backend has one. */
  via: Store["email"];
}): Promise<InviteEmailReport> {
  const accounts = await platformDb
    .select({ email: users.email, preferences: users.preferences })
    .from(users)
    .where(inArray(users.email, to))
    .catch(() => []);
  const registered = new Set(accounts.map((u) => u.email));
  // People with an account can turn share emails off (Settings → Notifications); access is granted either way.
  const optedOut = new Set(accounts.filter((u) => !notificationsOf(u.preferences).shareInvites).map((u) => u.email));
  const notebookPath = `/notebooks/${row.id}`;
  const report: InviteEmailReport = { sent: 0, failed: 0 };

  for (const address of to) {
    if (optedOut.has(address)) continue;
    const hasAccount = registered.has(address);
    const url = hasAccount ? `${appUrl()}${notebookPath}` : `${appUrl()}/sign-up?next=${encodeURIComponent(notebookPath)}`;
    const mail = notebookInviteEmail({
      inviterName: inviter.name,
      inviterEmail: inviter.email,
      notebookTitle: row.title,
      notebookEmoji: row.emoji,
      role,
      url,
      message: message || undefined,
      hasAccount,
    });
    const result: SendResult = await sendEmail({
      to: address,
      ...mail,
      fromName: inviter.name ? `${inviter.name} via Kai NoteBook` : "Kai NoteBook",
      replyTo: inviter.email,
    }, via);
    if (result.ok) report.sent++;
    else {
      report.failed++;
      report.error ??= result.error;
      // No point trying the rest if email isn't set up or we're being throttled.
      if (result.reason === "not-configured" || result.reason === "rate-limited") {
        report.failed += to.length - report.sent - report.failed;
        break;
      }
    }
  }
  return report;
}

const personSchema = z.object({
  notebookId: z.uuid(),
  email: z.string().trim().toLowerCase().max(254),
  role: z.enum([...SHARE_ROLES, "remove"]),
});

/** Changes an invited person's role, or removes their access. */
export async function updateSharePerson(input: z.input<typeof personSchema>): Promise<Result<object>> {
  const parsed = personSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That change couldn't be read." };

  const owned = await ownedNotebook(parsed.data.notebookId);
  if ("error" in owned) return { ok: false, error: owned.error };
  const { store } = owned;
  const where = and(eq(notebookShares.notebookId, owned.row.id), eq(notebookShares.email, parsed.data.email));

  try {
    if (parsed.data.role === "remove") {
      await store.db.delete(notebookShares).where(where);
      await syncShareDirectory(store, owned.row.id, [parsed.data.email], false);
    } else await store.db.update(notebookShares).set({ role: parsed.data.role }).where(where);
    return { ok: true };
  } catch (err) {
    console.error("updateSharePerson failed", err);
    return { ok: false, error: "Couldn't update access. Please try again." };
  }
}

const linkSchema = z.object({ notebookId: z.uuid(), access: z.enum(LINK_ACCESS) });

/** Sets what anyone signed in with the link may do. */
export async function setLinkAccess(input: z.input<typeof linkSchema>): Promise<Result<object>> {
  const parsed = linkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That setting couldn't be read." };

  const owned = await ownedNotebook(parsed.data.notebookId);
  if ("error" in owned) return { ok: false, error: owned.error };

  try {
    // Leave updatedAt alone: changing access isn't an edit to the notebook.
    await owned.store.db
      .update(notebooks)
      .set({ linkAccess: parsed.data.access, updatedAt: owned.row.updatedAt })
      .where(eq(notebooks.id, owned.row.id));
    return { ok: true };
  } catch (err) {
    console.error("setLinkAccess failed", err);
    return { ok: false, error: "Couldn't change link access. Please try again." };
  }
}
