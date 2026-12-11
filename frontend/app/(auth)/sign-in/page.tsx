import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SignInForm } from "@/components/auth/sign-in-form";
import { safeRedirect } from "@/lib/auth/constants";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Sign in · Kai NoteBook" };

const errorMessages: Record<string, string> = {
  oauth: "Google sign-in was not completed. Please try again.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const redirectTo = safeRedirect(next);

  const user = await getCurrentUser();
  if (user && user.accountType === "Google") redirect(redirectTo);

  return (
    <SignInForm
      next={next ? redirectTo : undefined}
      initialError={error ? (errorMessages[error] ?? errorMessages.oauth) : undefined}
    />
  );
}
