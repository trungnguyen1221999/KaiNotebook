"use client";

import { createContext, useContext } from "react";

/** The message shown wherever the admin demo may not do something. The backend refuses these too, with the same words. */
export const DEMO_DISABLED = "Disabled in the demo.";

const DemoContext = createContext(false);

/** Tells the admin pages whether the signed-in admin is the demo's throwaway account, so they can disable what it may not do. */
export function DemoProvider({ isDemo, children }: { isDemo: boolean; children: React.ReactNode }) {
  return <DemoContext.Provider value={isDemo}>{children}</DemoContext.Provider>;
}

export function useIsDemo() {
  return useContext(DemoContext);
}
