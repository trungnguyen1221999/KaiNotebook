import { NotebookPen } from "lucide-react";

import { BrandIcon } from "@/components/ui/brand-icon";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-3 tracking-tight", className)}>
      <BrandIcon className="size-10 rounded-lg shadow-lg shadow-brand/25">
        <NotebookPen className="size-5" />
      </BrandIcon>
      <span className="font-heading text-2xl font-bold">Kai NoteBook</span>
    </span>
  );
}
