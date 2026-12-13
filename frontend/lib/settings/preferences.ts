/** Notification switches on Settings → Notifications; each key is a field of the backend's account. */
export const NOTIFICATION_OPTIONS = [
  {
    key: "notifyOnShare",
    label: "Shared notebooks",
    description: "Email me when someone shares a notebook with me.",
  },
  {
    key: "notifyOnTaskRun",
    label: "Scheduled task results",
    description: "Email me when a scheduled task finishes. Turn this off to silence every task, whatever each one is set to.",
  },
] as const;

export type NotificationKey = (typeof NOTIFICATION_OPTIONS)[number]["key"];
export type NotificationSettings = Record<NotificationKey, boolean>;
