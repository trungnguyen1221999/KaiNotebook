import type { Metadata } from "next";
import { CreditCard } from "lucide-react";

import { AdminComingSoon } from "@/components/admin/admin-coming-soon";

export const metadata: Metadata = { title: "Plans · Admin · Kai NoteBook" };

export default function AdminPlansPage() {
  return (
    <AdminComingSoon
      icon={CreditCard}
      title="Plans"
      description="Managing plan pricing and limits will show up here."
    />
  );
}
