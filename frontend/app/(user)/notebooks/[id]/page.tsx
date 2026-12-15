import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BillingProvider } from "@/components/billing/billing-provider";
import { CustomTemplatesProvider } from "@/components/templates/custom-templates-context";
import { NotebookWorkspace } from "@/components/workspace/notebook-workspace";
import { requireUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/billing/service";
import { getAccessibleNotebook, getNotebookContent, getPublishedTemplates } from "@/lib/notebooks/queries";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  await requireUser(`/notebooks/${id}`);
  const notebook = await getAccessibleNotebook(id);
  return { title: notebook ? `${notebook.title} · Kai NoteBook` : "Notebook not found" };
}

export default async function NotebookPage({ params, searchParams }: Props) {
  const [{ id }, { page }] = await Promise.all([params, searchParams]);
  const user = await requireUser(`/notebooks/${id}`);
  const notebook = await getAccessibleNotebook(id);
  if (!notebook) notFound();
  const [content, entitlements, offered] = await Promise.all([
    getNotebookContent(notebook.id),
    // AI requests count against the signed-in user's plan, whoever owns the notebook.
    getEntitlements(),
    // The admin-made templates on offer, for the page menu's "Change template".
    getPublishedTemplates(),
  ]);

  return (
    <BillingProvider initial={entitlements}>
      <CustomTemplatesProvider used={content.customTemplates} offered={offered}>
        <NotebookWorkspace
          notebook={{ id: notebook.id, title: notebook.title, emoji: notebook.emoji, template: notebook.template, role: notebook.role }}
          initialDoc={content.doc}
          initialPageId={typeof page === "string" ? page : undefined}
          canInvite={user.accountType === "Google"}
        />
      </CustomTemplatesProvider>
    </BillingProvider>
  );
}
