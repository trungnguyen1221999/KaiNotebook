"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpenText, CalendarClock, History } from "lucide-react";

import { NotebookSearch } from "@/components/shelf/notebook-search";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/dashboard", label: "Notebooks", icon: BookOpenText, match: (p: string) => p === "/dashboard" },
  { href: "/dashboard/scheduled", label: "Scheduled tasks", icon: CalendarClock, match: (p: string) => p.startsWith("/dashboard/scheduled") },
  { href: "/dashboard/history", label: "Run history", icon: History, match: (p: string) => p.startsWith("/dashboard/history") },
] as const;

/** The dashboard's sections, as route tabs under the header. */
export function DashboardTabs({ counts }: { counts: { notebooks: number; tasks: number; running: number } }) {
  const pathname = usePathname();
  const badge = { "/dashboard": counts.notebooks, "/dashboard/scheduled": counts.tasks, "/dashboard/history": 0 } as const;

  return (
    <nav aria-label="Dashboard sections" className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
      {TABS.map(({ href, label, icon: Icon, match }) => {
        const active = match(pathname);
        const count = badge[href];
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-10 shrink-0 items-center gap-2 rounded-t-lg px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              "after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors",
              active ? "text-foreground after:bg-brand" : "text-muted-foreground hover:text-foreground after:bg-transparent",
            )}
          >
            <Icon className={cn("size-4", active && "text-brand-accent")} />
            {label}
            {count > 0 && <span className="rounded-full bg-muted px-1.5 text-[11px] leading-5 text-muted-foreground tabular-nums">{count}</span>}
            {href === "/dashboard/history" && counts.running > 0 && (
              <span className="flex items-center gap-1 rounded-full bg-sky-500/10 px-1.5 text-[11px] leading-5 text-sky-700 dark:text-sky-300">
                <span className="size-1.5 animate-pulse rounded-full bg-sky-500" />
                {counts.running} running
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/** Notebook search, shown on the Notebooks tab only. */
export function DashboardSearch({ className }: { className?: string }) {
  const pathname = usePathname();
  if (pathname !== "/dashboard") return null;
  return <NotebookSearch className={className} />;
}
