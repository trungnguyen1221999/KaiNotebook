"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Cloud, CreditCard, Palette, UserRound } from "lucide-react";

import { cn } from "@/lib/utils";

const SECTIONS = [
  { href: "/dashboard/settings/profile", label: "Profile & account", icon: UserRound },
  { href: "/dashboard/settings/appearance", label: "Appearance", icon: Palette },
  { href: "/dashboard/settings/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/settings/billing", label: "Plan & billing", icon: CreditCard },
  { href: "/dashboard/settings/connect", label: "CloudHike Connect", icon: Cloud },
] as const;

/** Settings sections: a sidebar on wide screens, a scrolling row on phones. */
export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings sections" className="md:w-56 md:shrink-0">
      <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] md:sticky md:top-32 md:mx-0 md:flex-col md:overflow-visible md:px-0">
        {SECTIONS.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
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
