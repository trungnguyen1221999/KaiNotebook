"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/** Dark "Navy" look by default; Light, Navy, Vintage or System remains in Settings → Appearance. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="dark" enableSystem themes={["light", "dark", "vintage"]} disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}
