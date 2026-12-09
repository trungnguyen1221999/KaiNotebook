import type { UserPreferences } from "@/db/schema";

/** Notification switches on Settings → Notifications, with their defaults. */
export const NOTIFICATION_OPTIONS = [
  {
    key: "shareInvites",
    label: "Shared notebooks",
    description: "Email me when someone shares a notebook with me.",
    default: true,
  },
  {
    key: "taskFailures",
    label: "Scheduled task failures",
    description: "Email me when a scheduled AI task fails to run.",
    default: true,
  },
  {
    key: "productUpdates",
    label: "Product updates",
    description: "Occasional emails about new features and improvements.",
    default: false,
  },
] as const;

export type NotificationKey = (typeof NOTIFICATION_OPTIONS)[number]["key"];
export type NotificationSettings = Record<NotificationKey, boolean>;

export function notificationsOf(prefs: UserPreferences | null | undefined): NotificationSettings {
  const saved = prefs?.notifications ?? {};
  return Object.fromEntries(NOTIFICATION_OPTIONS.map((o) => [o.key, saved[o.key] ?? o.default])) as NotificationSettings;
}
