import type { Metadata } from "next";
import { UserRound } from "lucide-react";

import { AdminComingSoon } from "@/components/admin/admin-coming-soon";

export const metadata: Metadata = { title: "User · Admin · Kai NoteBook" };

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await params;
  return (
    <AdminComingSoon
      icon={UserRound}
      title="User detail"
      description="A single account's profile, plan and activity will show up here."
    />
  );
}
