import Link from "next/link";
import { BookOpenText, Sparkles, Wand2, Workflow } from "lucide-react";

import { Logo } from "@/components/auth/logo";
import { ThemeToggle } from "@/components/theme-toggle";

const highlights = [
  {
    icon: BookOpenText,
    title: "Notebooks that think with you",
    body: "Capture ideas, research and meeting notes in one organized workspace.",
  },
  {
    icon: Wand2,
    title: "AI that understands context",
    body: "Summarize, rewrite and ask questions across everything you've written.",
  },
  {
    icon: Workflow,
    title: "Agents that do the busywork",
    body: "Turn notes into tasks, outlines and drafts without leaving the page.",
  },
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-[calc(100svh-var(--site-bar-h))] lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-zinc-950 text-zinc-50 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.04)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
        />

        <Link href="/" className="relative z-10 w-fit">
          <Logo className="text-zinc-50" />
        </Link>

        <div className="relative z-10 space-y-10">
          {/* @container lets the headline's cqw font size scale with the available
              width so "Write less busywork. Think more clearly." always fits one line. */}
          <div className="@container space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-zinc-300 backdrop-blur">
              <Sparkles className="size-3.5 text-amber-300" />
              Your second brain, now agentic
            </span>
            <h2 className="text-[clamp(1.35rem,4cqw,2.25rem)] leading-tight font-semibold tracking-tight whitespace-nowrap">
              Write less busywork. <span className="text-amber-300">Think more clearly.</span>
            </h2>
          </div>

          <ul className="max-w-md space-y-6">
            {highlights.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5">
                  <Icon className="size-5 text-amber-200" />
                </span>
                <div className="space-y-1">
                  <p className="font-medium">{title}</p>
                  <p className="text-sm leading-relaxed text-zinc-400">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-zinc-500">
          © {new Date().getFullYear()} Kai NoteBook. All rights reserved.
        </p>
      </aside>

      {/* Form panel */}
      <main className="flex flex-col bg-background px-4 py-8 sm:px-8">
        <div className="flex items-center justify-between gap-3 lg:justify-end">
          <Link href="/" className="inline-block lg:hidden">
            <Logo />
          </Link>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}
