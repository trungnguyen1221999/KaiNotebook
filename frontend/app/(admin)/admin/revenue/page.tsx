import type { Metadata } from "next";
import { Receipt } from "lucide-react";

import { AdminComingSoon } from "@/components/admin/admin-coming-soon";

export const metadata: Metadata = { title: "Revenue · Admin · Kai NoteBook" };

export default function AdminRevenuePage() {
  return (
    <AdminComingSoon
      icon={Receipt}
      title="Revenue"
      description="Subscription revenue, MRR and churn will show up here."
    />
  );
}
