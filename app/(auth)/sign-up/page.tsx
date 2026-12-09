import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SignUpForm } from "@/components/auth/sign-up-form";
import { safeRedirect } from "@/lib/auth/constants";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Create account · Kai NoteBook" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const redirectTo = safeRedirect(next);

  if (await getCurrentUser()) redirect(redirectTo);

  return <SignUpForm next={next ? redirectTo : undefined} />;
}
