import type { Metadata } from "next";

import { GoogleButton } from "@/components/auth/google-button";
import { NotificationSettings } from "@/components/settings/notification-settings";
import { SettingsSection } from "@/components/settings/section";
import { requireUser } from "@/lib/auth/session";
import { getMe } from "@/lib/settings/service";

export const metadata: Metadata = { title: "Notifications · Settings · Kai NoteBook" };

export default async function NotificationSettingsPage() {
  await requireUser("/dashboard/settings/notifications");
  const me = await getMe();

  if (me.accountType === "Guest") {
    return (
      <SettingsSection title="Email notifications" description="You need a Google account to receive notifications by email.">
        <div className="max-w-xs">
          <GoogleButton next="/dashboard/settings/notifications" label="Sign in with Google" />
        </div>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection title="Email notifications" description={<>Sent to {me.email}.</>}>
      <NotificationSettings initial={{ notifyOnShare: me.notifyOnShare, notifyOnTaskRun: me.notifyOnTaskRun }} />
    </SettingsSection>
  );
}
