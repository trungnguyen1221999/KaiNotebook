import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { TemplateEditor } from "@/components/admin/template-editor";
import { Button } from "@/components/ui/button";
import { getAdminTemplate } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Template · Admin · Kai NoteBook" };

export default async function EditTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await getAdminTemplate(id);
  if (!existing) notFound();

  return (
    <>
      <Button variant="ghost" size="sm" className="-ml-2" nativeButton={false} render={<Link href="/admin/templates" />}>
        <ArrowLeft data-icon="inline-start" />
        All templates
      </Button>
      <TemplateEditor existing={existing} />
    </>
  );
}
