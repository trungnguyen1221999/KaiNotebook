"use server";

import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import {
  BackendApiError,
  backendApi,
  fromApiLinkAccess,
  fromApiShareRole,
  toApiLinkAccess,
  toApiShareRole,
} from "@/lib/notebooks/api";
import { LINK_ACCESS, SHARE_ROLES, type ShareSettings } from "@/lib/notebooks/sharing";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

/** The `ShareSettingsDto` shape returned by the .NET backend's `GET /api/notebooks/{id}/share`. */
type ShareSettingsApiDto = {
  linkAccess: string;
  owner: { email: string | null; name: string | null; avatarUrl: string | null };
  people: { email: string; role: string; name: string | null; avatarUrl: string | null }[];
};

const errorOf = (err: unknown, fallback: string) => (err instanceof BackendApiError ? err.message : fallback);

/**
 * Who has access and the link access setting. The .NET backend owns sharing:
 * it checks that the caller is the owner, stores the shares and sends the
 * invite emails.
 */
export async function getShareSettings(notebookId: string): Promise<Result<{ settings: ShareSettings }>> {
  await requireUser();
  if (!z.uuid().safeParse(notebookId).success) return { ok: false, error: "Notebook not found." };

  try {
    const res = await backendApi(`/api/notebooks/${notebookId}/share`);
    const dto = (await res.json()) as ShareSettingsApiDto;
    return {
      ok: true,
      settings: {
        linkAccess: fromApiLinkAccess(dto.linkAccess),
        owner: { email: dto.owner.email ?? "", name: dto.owner.name, image: dto.owner.avatarUrl },
        people: dto.people.map((p) => ({ email: p.email, role: fromApiShareRole(p.role), name: p.name, image: p.avatarUrl })),
      },
    };
  } catch (err) {
    console.error("getShareSettings failed", err);
    return { ok: false, error: errorOf(err, "Couldn't load sharing settings.") };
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

/**
 * Gives people access by email. Re-inviting someone updates their role.
 * The backend emails people who are new to the notebook (when `notify`).
 */
export async function shareNotebook(input: z.input<typeof inviteSchema>): Promise<Result<{ added: number }>> {
  const user = await requireUser();
  // The backend refuses accounts without an email (guests), so say why instead of a generic "no permission".
  if (!user.email) return { ok: false, error: "Sign in with Google to invite people by email. As a guest, you can still share with the link below." };
  const parsed = inviteSchema.safeParse({ ...input, emails: input.emails.map((e) => e.trim().toLowerCase()).filter(Boolean) });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the email addresses." };
  const { notebookId, emails, role, notify, message } = parsed.data;

  try {
    const res = await backendApi(`/api/notebooks/${notebookId}/share`, {
      method: "POST",
      body: JSON.stringify({ emails: [...new Set(emails)], role: toApiShareRole(role), notify, message: notify ? message || null : null }),
    });
    return { ok: true, added: (await res.json()) as number };
  } catch (err) {
    console.error("shareNotebook failed", err);
    return { ok: false, error: errorOf(err, "Couldn't share the notebook. Please try again.") };
  }
}

const personSchema = z.object({
  notebookId: z.uuid(),
  email: z.string().trim().toLowerCase().max(254),
  role: z.enum([...SHARE_ROLES, "remove"]),
});

/** Changes an invited person's role, or removes their access. */
export async function updateSharePerson(input: z.input<typeof personSchema>): Promise<Result<object>> {
  await requireUser();

  const parsed = personSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That change couldn't be read." };
  const { notebookId, email, role } = parsed.data;

  try {
    await backendApi(`/api/notebooks/${notebookId}/share/people`, {
      method: "PATCH",
      body: JSON.stringify({ email, newRole: role === "remove" ? null : toApiShareRole(role) }),
    });
    return { ok: true };
  } catch (err) {
    console.error("updateSharePerson failed", err);
    return { ok: false, error: errorOf(err, "Couldn't update access. Please try again.") };
  }
}

const linkSchema = z.object({ notebookId: z.uuid(), access: z.enum(LINK_ACCESS) });

/** Sets what anyone signed in with the link may do. */
export async function setLinkAccess(input: z.input<typeof linkSchema>): Promise<Result<object>> {
  await requireUser();

  const parsed = linkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That setting couldn't be read." };

  try {
    await backendApi(`/api/notebooks/${parsed.data.notebookId}/link-access`, {
      method: "PATCH",
      body: JSON.stringify({ access: toApiLinkAccess(parsed.data.access) }),
    });
    return { ok: true };
  } catch (err) {
    console.error("setLinkAccess failed", err);
    return { ok: false, error: errorOf(err, "Couldn't change link access. Please try again.") };
  }
}
