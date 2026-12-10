import type { Metadata } from "next";
import { LayoutDashboard } from "lucide-react";

import { AdminComingSoon } from "@/components/admin/admin-coming-soon";

export const metadata: Metadata = { title: "Admin · Kai NoteBook" };

export default function AdminOverviewPage() {
  return (
    <AdminComingSoon
      icon={LayoutDashboard}
      title="Overview"
      description="Platform-wide stats (signups, active notebooks, AI usage) will show up here."
    />
  );
}
