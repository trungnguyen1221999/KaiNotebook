import type { Metadata } from "next";
import { Users } from "lucide-react";

import { AdminComingSoon } from "@/components/admin/admin-coming-soon";

export const metadata: Metadata = { title: "Users · Admin · Kai NoteBook" };

export default function AdminUsersPage() {
  return (
    <AdminComingSoon
      icon={Users}
      title="Users"
      description="The list of every account, with search and filters, will show up here."
    />
  );
}
