"use client";

import { useSyncExternalStore } from "react";
import { Check, Monitor, Moon, ScrollText, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { BrandIcon } from "@/components/ui/brand-icon";
import { cn } from "@/lib/utils";

const THEMES = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "vintage", label: "Vintage", icon: ScrollText },
  { id: "system", label: "System", icon: Monitor },
] as const;

const PREVIEW_COLORS = {
  light: { bg: "bg-white", bar: "bg-zinc-200", swatch: "bg-zinc-100" },
  dark: { bg: "bg-zinc-900", bar: "bg-zinc-700", swatch: "bg-zinc-800" },
  vintage: { bg: "bg-amber-50", bar: "bg-amber-200", swatch: "bg-amber-100" },
} as const;

/** A miniature of the dashboard in one theme. */
function Preview({ variant }: { variant: keyof typeof PREVIEW_COLORS }) {
  const { bg, bar, swatch } = PREVIEW_COLORS[variant];
  return (
    <div className={cn("h-full w-full p-2.5", bg)}>
      <div className={cn("mb-2 h-2 w-10 rounded-full", bar)} />
      <div className="grid grid-cols-3 gap-1.5">
        <div className="aspect-[3/4] rounded bg-brand" />
        <div className="aspect-[3/4] rounded bg-gradient-to-br from-sky-400 to-teal-400" />
        <div className={cn("aspect-[3/4] rounded", swatch)} />
      </div>
    </div>
  );
}

const subscribe = () => () => {};

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  // The saved theme is only known in the browser.
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const current = mounted ? (theme ?? "light") : null;

  return (
    <div role="radiogroup" aria-label="Theme" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {THEMES.map(({ id, label, icon: Icon }) => {
        const active = current === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(id)}
            className={cn(
              "group overflow-hidden rounded-xl border text-left transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              active ? "border-brand-accent ring-1 ring-brand-accent" : "hover:border-foreground/20",
            )}
          >
            <div className="aspect-[16/9] overflow-hidden border-b">
              {id === "system" ? (
                <div className="grid h-full grid-cols-2">
                  <Preview variant="light" />
                  <Preview variant="dark" />
                </div>
              ) : (
                <Preview variant={id} />
              )}
            </div>
            <div className="flex items-center gap-2 px-3 py-2.5 text-sm font-medium">
              <Icon className="size-4 text-muted-foreground" />
              {label}
              {active && (
                <BrandIcon className="ml-auto size-4 rounded-full">
                  <Check className="size-3" strokeWidth={3} />
                </BrandIcon>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
