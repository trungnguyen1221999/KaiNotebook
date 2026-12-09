import type { Metadata } from "next";

import { ConnectSettings } from "@/components/settings/connect-settings";
import { requireUser } from "@/lib/auth/session";
import { backendSummary } from "@/lib/backend/service";
import { ownBackendOf } from "@/lib/billing/service";

export const metadata: Metadata = { title: "CloudHike Connect · Settings · Kai NoteBook" };

export default async function ConnectSettingsPage() {
  const user = await requireUser("/dashboard/settings/connect");
  const [summary, own] = await Promise.all([backendSummary(user.id), ownBackendOf(user.id)]);
  return <ConnectSettings summary={summary} own={own} />;
}
