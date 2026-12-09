"use client";

import { useSyncExternalStore } from "react";
import { Check, Monitor, Moon, ScrollText, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const THEMES = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Navy", icon: Moon },
  { id: "vintage", label: "Vintage", icon: ScrollText },
  { id: "system", label: "System", icon: Monitor },
] as const;

const subscribe = () => () => {};

/** A compact theme switcher for places without the full Settings → Appearance picker. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  // The saved theme is only known in the browser.
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const current = mounted ? (theme ?? "dark") : "dark";
  const CurrentIcon = THEMES.find((t) => t.id === current)?.icon ?? Sun;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon" aria-label="Switch theme">
            <CurrentIcon className="size-4" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="min-w-40">
        {THEMES.map(({ id, label, icon: Icon }) => (
          <DropdownMenuItem key={id} onClick={() => setTheme(id)}>
            <Icon className="size-4" />
            {label}
            {current === id && <Check className="ml-auto size-3.5" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
