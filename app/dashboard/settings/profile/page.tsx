import type { Metadata } from "next";

import { ProfileForm, SignOutButton } from "@/components/settings/profile-form";
import { SettingsRow, SettingsSection } from "@/components/settings/section";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Profile · Settings · Kai NoteBook" };

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });

export default async function ProfileSettingsPage() {
  const user = await requireUser("/dashboard/settings/profile");

  return (
    <>
      <SettingsSection title="Profile" description="How you appear to people you share notebooks with.">
        <ProfileForm name={user.name} email={user.email} image={user.image} />
      </SettingsSection>

      <SettingsSection title="Account">
        <SettingsRow label="Email" description="Used to sign in and to receive shared notebooks.">
          <span className="text-sm text-muted-foreground">{user.email}</span>
        </SettingsRow>
        <SettingsRow label="Sign-in method">
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{user.provider === "google" ? "Google" : "Email & password"}</span>
        </SettingsRow>
        <SettingsRow label="Member since">
          <span className="text-sm text-muted-foreground">{dateFormat.format(user.createdAt)}</span>
        </SettingsRow>
        <SettingsRow label="Sign out" description="Sign out of Kai NoteBook on this device.">
          <SignOutButton />
        </SettingsRow>
      </SettingsSection>
    </>
  );
}
