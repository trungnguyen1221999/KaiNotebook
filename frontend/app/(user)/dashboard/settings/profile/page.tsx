import type { Metadata } from "next";

import { GoogleButton } from "@/components/auth/google-button";
import { DeleteAccountButton, SignOutButton } from "@/components/settings/account-controls";
import { SettingsRow, SettingsSection } from "@/components/settings/section";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { requireUser } from "@/lib/auth/session";
import { getMe } from "@/lib/settings/service";

export const metadata: Metadata = { title: "Profile · Settings · Kai NoteBook" };

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });

function initials(name: string | null, email: string | null) {
  return (name?.trim() || email || "G")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export default async function ProfileSettingsPage() {
  await requireUser("/dashboard/settings/profile");
  const me = await getMe();
  const guest = me.accountType === "Guest";

  return (
    <>
      <SettingsSection title="Profile" description={guest ? "You're using Kai NoteBook as a guest." : "Your Google account, as people you share notebooks with see you."}>
        <div className="flex items-center gap-4">
          <Avatar className="size-16">
            {me.avatarUrl && <AvatarImage src={me.avatarUrl} alt="" />}
            <AvatarFallback className="bg-brand text-lg font-medium text-brand-foreground">{initials(me.name, me.email)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-medium">{me.name || (guest ? "Guest" : me.email)}</p>
            {me.email && <p className="truncate text-sm text-muted-foreground">{me.email}</p>}
          </div>
        </div>
      </SettingsSection>

      {guest && (
        <SettingsSection title="Sign in with Google" description="Keep everything you made as a guest, use it on any device, and get email notifications.">
          <div className="max-w-xs">
            <GoogleButton next="/dashboard/settings/profile" label="Sign in with Google" />
          </div>
        </SettingsSection>
      )}

      <SettingsSection title="Account">
        <SettingsRow label="Sign-in method">
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{guest ? "Guest" : "Google"}</span>
        </SettingsRow>
        <SettingsRow label="Member since">
          <span className="text-sm text-muted-foreground">{dateFormat.format(new Date(me.createdAt))}</span>
        </SettingsRow>
        <SettingsRow label="Sign out" description="Sign out of Kai NoteBook on this device.">
          <SignOutButton />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Delete account" description="Permanently deletes your notebooks and their files, your scheduled tasks and your access to shared notebooks. This can't be undone.">
        <DeleteAccountButton />
      </SettingsSection>
    </>
  );
}
