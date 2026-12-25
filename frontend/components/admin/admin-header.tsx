"use client";

import Link from "next/link";
import { BookOpenText, LayoutDashboard } from "lucide-react";

import { Logo } from "@/components/auth/logo";
import { UserMenu } from "@/components/shelf/user-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";

/** The admin site's top bar (a client component, because the menu links carry icons): the logo (back to the overview), the theme switch and the account menu, like the rest of the app. */
export function AdminHeader({ name, email, image, isDemo }: { name: string | null; email: string | null; image: string | null; isDemo: boolean }) {
  return (
    <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-lg">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/admin" aria-label="Admin overview" className="flex items-center gap-3 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Logo />
          <Badge variant="secondary">{isDemo ? "Admin demo" : "Admin"}</Badge>
        </Link>

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <UserMenu
            name={name}
            email={email}
            image={image}
            badge={isDemo ? "Demo" : undefined}
            links={[
              { label: "Admin overview", icon: LayoutDashboard, href: "/admin" },
              { label: "Open notebooks", icon: BookOpenText, href: "/dashboard" },
            ]}
          />
        </div>
      </div>
    </header>
  );
}
