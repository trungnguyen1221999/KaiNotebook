"use client";

import { createContext, useContext } from "react";

const AccountContext = createContext({ guest: false });

/** Lets the dashboard's client components know whether the visitor is a guest, who has no email address to notify. */
export function AccountProvider({ guest, children }: { guest: boolean; children: React.ReactNode }) {
  return <AccountContext.Provider value={{ guest }}>{children}</AccountContext.Provider>;
}

export const useIsGuest = () => useContext(AccountContext).guest;
