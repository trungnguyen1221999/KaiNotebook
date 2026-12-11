"use server";

import { redirect } from "next/navigation";

import { clearSessionCookie } from "@/lib/auth/session";

export async function signOutAction() {
  // The JWT is stateless — there's nothing to invalidate server-side, just drop the cookie.
  await clearSessionCookie();
  redirect("/");
}
