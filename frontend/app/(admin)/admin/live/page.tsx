import type { Metadata } from "next";

import { LiveDashboard } from "@/components/admin/live-dashboard";
import { getLiveView } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Live View · Admin · Kai NoteBook" };

/** The first picture is made here on the server; the page then keeps itself current over a realtime connection. */
export default async function LiveViewPage() {
  return <LiveDashboard initial={await getLiveView()} />;
}
