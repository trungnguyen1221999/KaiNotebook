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
  searchParams: Promise<{ next?: string; error?: string; verified?: string }>;
}) {
  const { next, error, verified } = await searchParams;
  const redirectTo = safeRedirect(next);

  if (await getCurrentUser()) redirect(redirectTo);

  return (
    <SignInForm
      next={next ? redirectTo : undefined}
      initialError={error ? (errorMessages[error] ?? errorMessages.oauth) : undefined}
      notice={verified ? "Your email is verified. Sign in to continue." : undefined}
    />
  );
}
