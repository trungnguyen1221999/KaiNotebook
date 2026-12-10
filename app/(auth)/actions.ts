"use server";

import { redirect } from "next/navigation";

import { signOutSession } from "@/lib/auth/cloudhike";
import { clearSessionCookie, getSessionToken } from "@/lib/auth/session";

export async function signOutAction() {
  const token = await getSessionToken();
  if (token) await signOutSession(token);
  await clearSessionCookie();
  redirect("/");
}
