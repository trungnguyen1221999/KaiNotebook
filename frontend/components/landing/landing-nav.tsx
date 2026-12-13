import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Logo } from "@/components/auth/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/shelf/user-menu";
import { Button } from "@/components/ui/button";

const LINKS = [
  { href: "#features", label: "Features" },
  { href: "#templates", label: "Templates" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
];

// Signed out (neither Google nor guest): only "Sign in". Signed in, guest or Google: "Open notebooks" and the account menu.
export function LandingNav({ user }: { user: { name: string | null; email: string | null; image: string | null } | null }) {
  return (
    <header className="sticky top-0 z-50 border-b border-transparent bg-background/70 backdrop-blur-xl supports-backdrop-filter:bg-background/60">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Link href="/" aria-label="Kai NoteBook home" className="shrink-0">
          <Logo />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {LINKS.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <>
              <Button nativeButton={false} render={<Link href="/dashboard" />} className="h-9 rounded-lg px-3 sm:px-3.5">
                <span>
                  <span className="max-sm:hidden">Open notebooks</span>
                  <span className="sm:hidden">Notebooks</span>
                </span>
                <ArrowRight data-icon="inline-end" className="max-sm:hidden" />
              </Button>
              <UserMenu name={user.name} email={user.email} image={user.image} />
            </>
          ) : (
            <Button nativeButton={false} render={<Link href="/sign-in" />} className="h-9 rounded-lg px-3 sm:px-3.5">
              Sign in
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
