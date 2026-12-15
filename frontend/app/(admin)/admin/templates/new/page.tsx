import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { TemplateEditor } from "@/components/admin/template-editor";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "New template · Admin · Kai NoteBook" };

export default function NewTemplatePage() {
  return (
    <>
      <Button variant="ghost" size="sm" className="-ml-2" nativeButton={false} render={<Link href="/admin/templates" />}>
        <ArrowLeft data-icon="inline-start" />
        All templates
      </Button>
      <TemplateEditor />
    </>
  );
}
