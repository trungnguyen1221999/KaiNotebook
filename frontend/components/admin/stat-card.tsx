import type { LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** One headline number on the admin pages: a label, the value, and a short line that puts it in context. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  /** `warn` draws attention to a number that should be zero, such as stuck runs. */
  tone?: "default" | "warn";
}) {
  return (
    <Card size="sm">
      <CardContent className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {Icon && <Icon className={cn("size-4", tone === "warn" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")} />}
        </div>
        <p className={cn("text-2xl font-semibold tracking-tight tabular-nums", tone === "warn" && "text-amber-700 dark:text-amber-400")}>{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
