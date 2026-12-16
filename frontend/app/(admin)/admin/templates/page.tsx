import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CustomTemplatePreview } from "@/components/templates/custom-template-preview";
import { TEMPLATE_CATEGORIES } from "@/lib/notebooks/templates";
import { formatDate } from "@/lib/admin/format";
import { listAdminTemplates } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Templates · Admin · Kai NoteBook" };

export default async function AdminTemplatesPage() {
  const templates = await listAdminTemplates();
  const categoryLabel = (id: string) => TEMPLATE_CATEGORIES.find((c) => c.id === id)?.label ?? id;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Templates</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Page templates people can choose: the ones the app started with and the ones you make. A template is a page colour, basic parts (lines, grid, dots, boxes, labels) and the sections the AI writes
            into, never HTML. A draft is visible only here until you offer it, and one you stop offering keeps working on the pages that already use it.
          </p>
        </div>
        <Button nativeButton={false} render={<Link href="/admin/templates/new" />}>
          <Plus data-icon="inline-start" />
          New template
        </Button>
      </div>

      {templates.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-6 py-16 text-center text-sm text-muted-foreground">No templates yet. Make the first one.</div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {templates.map(({ template: t, usage, updatedAt }) => (
            <li key={t.id}>
              <Link
                href={`/admin/templates/${t.id}`}
                className="flex gap-4 rounded-2xl border bg-card p-4 transition-colors outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <CustomTemplatePreview spec={t.spec} className="w-20 shrink-0 self-start" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span aria-hidden>{t.emoji}</span>
                    <h3 className="truncate font-medium">{t.name}</h3>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{t.description || "No description"}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className={t.published ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"}>
                      {t.published ? "Offered" : t.builtInKey ? "Retired" : "Draft"}
                    </Badge>
                    {t.builtInKey && <Badge variant="secondary">Built-in</Badge>}
                    <Badge variant="outline">{categoryLabel(t.category)}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {usage.notebooks} {usage.notebooks === 1 ? "notebook" : "notebooks"} · {usage.pages} {usage.pages === 1 ? "page" : "pages"} · v{t.version} · {formatDate(updatedAt)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
