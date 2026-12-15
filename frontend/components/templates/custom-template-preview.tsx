import { CustomPaper } from "@/components/templates/custom-paper";
import type { TemplateSpec } from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

/** A miniature of an admin-made template, the same size and look as the built-in templates' preview cards. */
export function CustomTemplatePreview({ spec, className }: { spec: TemplateSpec; className?: string }) {
  return (
    <div className={cn("relative aspect-[3/4] overflow-hidden rounded-lg shadow-sm ring-1 ring-black/5 dark:ring-white/10", className)}>
      <CustomPaper spec={spec} />
    </div>
  );
}
