import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BillingProvider } from "@/components/billing/billing-provider";
import { NotebookWorkspace } from "@/components/workspace/notebook-workspace";
import { requireUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/billing/service";
import { getAccessibleNotebook, getNotebookContent } from "@/lib/notebooks/queries";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser(`/notebooks/${id}`);
  const notebook = await getAccessibleNotebook(user, id);
  return { title: notebook ? `${notebook.title} · Kai NoteBook` : "Notebook not found" };
}

export default async function NotebookPage({ params, searchParams }: Props) {
  const [{ id }, { page }] = await Promise.all([params, searchParams]);
  const user = await requireUser(`/notebooks/${id}`);
  const notebook = await getAccessibleNotebook(user, id);
  if (!notebook) notFound();
  const [content, entitlements] = await Promise.all([
    getNotebookContent(notebook.store, notebook.id, notebook.template),
    // AI requests count against the signed-in user's plan, whoever owns the notebook.
    getEntitlements(user.id),
  ]);

  return (
    <BillingProvider initial={entitlements}>
    <NotebookWorkspace
      notebook={{ id: notebook.id, title: notebook.title, emoji: notebook.emoji, template: notebook.template, role: notebook.role }}
      initialDoc={content}
      initialPageId={typeof page === "string" ? page : undefined}
    />
    </BillingProvider>
  );
}
