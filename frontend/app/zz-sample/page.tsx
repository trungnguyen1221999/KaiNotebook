// TEMPORARY harness (deleted before finishing): shows the generated sample notebook in the real workspace, view only.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { CustomTemplatesProvider } from "@/components/templates/custom-templates-context";
import { NotebookWorkspace } from "@/components/workspace/notebook-workspace";
import type { NotebookDoc } from "@/lib/notebooks/elements";
import { getPublishedTemplates } from "@/lib/notebooks/queries";

export const dynamic = "force-dynamic";

export default async function Harness({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  const sample = JSON.parse(readFileSync(resolve(process.cwd(), "../backend/src/KaiNoteBook.Application/Samples/clean-architecture.json"), "utf8"));
  const doc: NotebookDoc = {
    pages: sample.pages.map((p: { id: string; template: string }) => ({ id: p.id, template: p.template.toLowerCase() })),
    elements: sample.pages.flatMap((p: { elements: unknown[] }) => p.elements),
  } as NotebookDoc;
  const offered = await getPublishedTemplates();
  const index = Number(page);
  const initialPageId = Number.isInteger(index) && sample.pages[index] ? sample.pages[index].id : undefined;

  return (
    <CustomTemplatesProvider used={[]} offered={offered}>
      <NotebookWorkspace notebook={{ id: sample.id, title: sample.title, emoji: sample.emoji, template: "blank", role: "view" }} initialDoc={doc} initialPageId={initialPageId} canInvite={false} />
    </CustomTemplatesProvider>
  );
}
