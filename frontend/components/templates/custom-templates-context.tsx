"use client";

import { createContext, useContext, useLayoutEffect, useMemo } from "react";

import { setCustomTemplates } from "@/lib/notebooks/template-guides";
import { indexTemplates, type CustomTemplate, type CustomTemplates } from "@/lib/notebooks/templates";

type Value = {
  /** Every template this screen can draw (the ones a notebook's pages use, and the ones on offer), by id and, for the ones the app started with, by key. */
  byId: CustomTemplates;
  /** The templates on offer, for pickers. */
  offered: CustomTemplate[];
};

const Context = createContext<Value>({ byId: {}, offered: [] });

/**
 * Tells everything below which templates exist, so a page can draw its paper and a picker can list them. `used` are the ones the pages already
 * use (even if an admin has stopped offering them) and `offered` the ones people can choose now.
 */
export function CustomTemplatesProvider({ used = {}, offered = [], children }: { used?: CustomTemplates; offered?: CustomTemplate[]; children: React.ReactNode }) {
  const value = useMemo<Value>(() => ({ byId: { ...indexTemplates(offered), ...used }, offered }), [used, offered]);
  // The code that writes text into a page's printed sections isn't a component, so it learns the templates here.
  useLayoutEffect(() => setCustomTemplates(value.byId), [value]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useCustomTemplates = () => useContext(Context);
