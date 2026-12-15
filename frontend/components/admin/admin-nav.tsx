"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesColumn, CreditCard, KeyRound, LayoutDashboard, LayoutTemplate, Radio, Receipt, ScrollText, Users } from "lucide-react";

import { cn } from "@/lib/utils";

const SECTIONS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/live", label: "Live View", icon: Radio },
  { href: "/admin/traffic", label: "Traffic", icon: ChartNoAxesColumn },
  { href: "/admin/revenue", label: "Revenue", icon: Receipt },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/plans", label: "Plans", icon: CreditCard },
  { href: "/admin/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/admin/integrations", label: "Integrations", icon: KeyRound },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText },
] as const;

/** The admin area's sections. The layout has already checked the user is an admin. */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin sections" className="md:w-56 md:shrink-0">
      <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] md:sticky md:top-8 md:mx-0 md:flex-col md:overflow-visible md:px-0">
        {SECTIONS.map(({ href, label, icon: Icon }) => {
          const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <Icon className={cn("size-4", active && "text-brand-accent")} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
