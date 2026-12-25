"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, LogOut, Settings, Sparkles } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { LucideIcon } from "lucide-react";

import { PLAN_NAMES, type PlanId } from "@/lib/billing/plans";

type UserMenuProps = {
  name: string | null;
  email: string | null;
  image: string | null;
  /** Left out where the plan isn't known (e.g. the landing page): no plan badge is shown. */
  plan?: PlanId;
  /** Replaces the default links (Settings, Billing, Plans), for an area where those don't apply, such as the admin site. */
  links?: { label: string; icon: LucideIcon; href: string }[];
  /** A small label next to the name instead of the plan, for example "Demo". */
  badge?: string;
};

function initials(name: string | null, email: string | null) {
  const source = name?.trim() || email || "Guest";
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function UserMenu({ name, email, image, plan, links: customLinks, badge }: UserMenuProps) {
  const router = useRouter();
  const [signingOut, startSignOut] = useTransition();
  const links = customLinks ?? [
    { label: "Settings", icon: Settings, href: "/dashboard/settings/profile" },
    { label: "Billing", icon: CreditCard, href: "/dashboard/settings/billing" },
    { label: plan === "free" ? "Upgrade plan" : "Plans & pricing", icon: Sparkles, href: "/dashboard/pricing" },
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Open account menu"
        className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Avatar className="size-9">
          {image && <AvatarImage src={image} alt="" />}
          <AvatarFallback className="bg-brand text-xs font-medium text-brand-foreground">
            {initials(name, email)}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={8} className="w-60">
        <div className="flex items-center gap-3 px-2 py-2">
          <Avatar size="lg">
            {image && <AvatarImage src={image} alt="" />}
            <AvatarFallback>{initials(name, email)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <span className="truncate">{name ?? "Your account"}</span>
              {badge && <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10px] leading-4 font-medium text-muted-foreground">{badge}</span>}
              {plan && (
                <span
                  className={
                    plan === "free"
                      ? "shrink-0 rounded-full bg-muted px-1.5 text-[10px] leading-4 font-medium text-muted-foreground"
                      : "shrink-0 rounded-full bg-brand px-1.5 text-[10px] leading-4 font-medium text-brand-foreground"
                  }
                >
                  {PLAN_NAMES[plan]}
                </span>
              )}
            </p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {links.map(({ label, icon: Icon, href }) => (
            <DropdownMenuItem key={label} className="py-1.5" onClick={() => router.push(href)}>
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          className="py-1.5"
          disabled={signingOut}
          onClick={() => startSignOut(() => signOutAction())}
        >
          <LogOut />
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
