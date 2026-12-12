import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SharedNotebookSignIn } from "@/components/auth/shared-notebook-sign-in";
import { getCurrentUser } from "@/lib/auth/session";
import { getInvitePreview } from "@/lib/notebooks/queries";

export const metadata: Metadata = { title: "Shared notebook · Kai NoteBook" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where a signed-out visitor lands when they open a shared notebook (from an
 * invite email or a copied link): a sign-in screen that says what's been shared.
 */
export default async function SharedNotebookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) redirect("/sign-in");
  const notebookPath = `/notebooks/${id}`;

  const user = await getCurrentUser();
  if (user?.accountType === "Google") redirect(notebookPath);

  const preview = await getInvitePreview(id);
  if (!preview) redirect(`/sign-in?next=${encodeURIComponent(notebookPath)}`);

  return <SharedNotebookSignIn notebookId={id} title={preview.title} emoji={preview.emoji} ownerName={preview.ownerName} />;
}
