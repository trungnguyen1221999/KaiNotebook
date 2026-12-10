import type { Metadata } from "next";

import { NotificationSettings } from "@/components/settings/notification-settings";
import { SettingsSection } from "@/components/settings/section";
import { requireUser } from "@/lib/auth/session";
import { notificationsOf } from "@/lib/settings/preferences";

export const metadata: Metadata = { title: "Notifications · Settings · Kai NoteBook" };

export default async function NotificationSettingsPage() {
  const user = await requireUser("/dashboard/settings/notifications");
  return (
    <SettingsSection title="Email notifications" description={<>Sent to {user.email}. Billing receipts always come from Stripe.</>}>
      <NotificationSettings initial={notificationsOf(user.preferences)} />
    </SettingsSection>
  );
}
