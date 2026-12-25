import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SampleStart } from "@/components/auth/sample-start";
import { getCurrentUser } from "@/lib/auth/session";
import { getSampleNotebooks } from "@/lib/notebooks/queries";

export const metadata: Metadata = { title: "Sample notebook · Kai NoteBook" };

/**
 * Where "View sample notebook" leads. Someone signed in goes straight to the first sample; anyone else is signed in as a guest first, so a
 * visitor can look around without making an account.
 */
export default async function SamplePage() {
  if (!(await getCurrentUser())) return <SampleStart />;

  const samples = await getSampleNotebooks().catch(() => []);
  redirect(samples[0] ? `/notebooks/${samples[0].id}` : "/dashboard");
}
