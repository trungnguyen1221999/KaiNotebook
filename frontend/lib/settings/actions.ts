"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { clearSessionCookie, requireUser } from "@/lib/auth/session";
import { NOTIFICATION_OPTIONS, type NotificationKey } from "@/lib/settings/preferences";
import * as service from "@/lib/settings/service";

type Result = { ok: true } | { ok: false; error: string };

const KEYS = NOTIFICATION_OPTIONS.map((o) => o.key) as [NotificationKey, ...NotificationKey[]];

/** Turns one email notification on or off. */
export async function setNotification(key: NotificationKey, enabled: boolean): Promise<Result> {
  await requireUser();
  const parsed = z.object({ key: z.enum(KEYS), enabled: z.boolean() }).safeParse({ key, enabled });
  if (!parsed.success) return { ok: false, error: "Unknown setting." };
  try {
    await service.updateNotifications({ [parsed.data.key]: parsed.data.enabled });
    revalidatePath("/dashboard/settings/notifications");
    return { ok: true };
  } catch (err) {
    console.error("setNotification failed", err);
    return { ok: false, error: "Couldn't save that setting. Please try again." };
  }
}

/** Permanently deletes the account and everything in it, then ends the session. The caller sends the browser home. */
export async function deleteAccount(): Promise<Result> {
  await requireUser();
  try {
    await service.deleteAccount();
  } catch (err) {
    console.error("deleteAccount failed", err);
    return { ok: false, error: "Couldn't delete your account. Please try again." };
  }
  await clearSessionCookie();
  return { ok: true };
}
