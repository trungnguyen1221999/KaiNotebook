"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { db, users } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { NOTIFICATION_OPTIONS, notificationsOf, type NotificationKey } from "@/lib/settings/preferences";

type Result = { ok: true } | { ok: false; error: string };

const nameSchema = z.string().trim().min(1, "Enter your name.").max(80, "Names must be 80 characters or fewer.");

/** Updates the name shown across the app (avatars, shares, invite emails). */
export async function updateProfileName(name: string): Promise<Result> {
  const user = await requireUser();
  const parsed = nameSchema.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a valid name." };
  await db.update(users).set({ name: parsed.data }).where(eq(users.id, user.id));
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

const KEYS = NOTIFICATION_OPTIONS.map((o) => o.key) as [NotificationKey, ...NotificationKey[]];

/** Turns one email notification on or off. */
export async function setNotification(key: NotificationKey, enabled: boolean): Promise<Result> {
  const user = await requireUser();
  const parsed = z.object({ key: z.enum(KEYS), enabled: z.boolean() }).safeParse({ key, enabled });
  if (!parsed.success) return { ok: false, error: "Unknown setting." };
  const notifications = { ...notificationsOf(user.preferences), [parsed.data.key]: parsed.data.enabled };
  await db
    .update(users)
    .set({ preferences: { ...user.preferences, notifications } })
    .where(eq(users.id, user.id));
  return { ok: true };
}
