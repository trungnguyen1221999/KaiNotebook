"use client";

import { createContext, useContext, useMemo } from "react";

import type { CustomTemplate, CustomTemplates } from "@/lib/notebooks/templates";

type Value = {
  /** Every admin-made template this screen can draw, by id (the ones a notebook's pages use, and the ones on offer). */
  byId: CustomTemplates;
  /** The admin-made templates on offer, for pickers. */
  offered: CustomTemplate[];
};

const Context = createContext<Value>({ byId: {}, offered: [] });

/**
 * Tells everything below which admin-made templates exist, so a page can draw `custom:<id>` and a picker can list them. `used` are the ones the
 * pages already use (even if an admin has stopped offering them) and `offered` the ones people can choose now.
 */
export function CustomTemplatesProvider({ used = {}, offered = [], children }: { used?: CustomTemplates; offered?: CustomTemplate[]; children: React.ReactNode }) {
  const value = useMemo<Value>(() => ({ byId: { ...Object.fromEntries(offered.map((t) => [t.id, t])), ...used }, offered }), [used, offered]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useCustomTemplates = () => useContext(Context);
