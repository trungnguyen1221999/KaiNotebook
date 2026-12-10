import type { Metadata } from "next";

import { ThemePicker } from "@/components/settings/theme-picker";
import { SettingsSection } from "@/components/settings/section";

export const metadata: Metadata = { title: "Appearance · Settings · Kai NoteBook" };

export default function AppearanceSettingsPage() {
  return (
    <SettingsSection title="Theme" description="Choose how Kai NoteBook looks on this device.">
      <ThemePicker />
    </SettingsSection>
  );
}
