import { cn } from "@/lib/utils";

/**
 * The app's one gold icon badge — the logo, feature icons, agent headers and
 * empty-state illustrations all render through here instead of each spot
 * re-typing "bg-brand text-brand-foreground ...". Change the look once, it
 * changes everywhere.
 */
export function BrandIcon({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("flex items-center justify-center rounded-xl bg-brand text-brand-foreground", className)}>{children}</span>;
}
