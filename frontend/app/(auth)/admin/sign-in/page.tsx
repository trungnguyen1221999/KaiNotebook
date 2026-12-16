import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AdminSignInForm } from "@/components/auth/admin-sign-in-form";
import { safeRedirect } from "@/lib/auth/constants";
import { getAuthOptions } from "@/lib/auth/options";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Admin sign-in · Kai NoteBook" };

const errorMessages: Record<string, string> = {
  oauth: "Google sign-in was not completed. Please try again.",
};

/** Where admins sign in: Google (only an account on the admin list gets in), or a throwaway demo account for looking around. */
export default async function AdminSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const redirectTo = next ? safeRedirect(next, "/admin") : "/admin";

  const user = await getCurrentUser();
  if (user && (user.role === "Admin" || user.role === "DemoAdmin")) redirect(redirectTo);

  const options = await getAuthOptions();

  return (
    <AdminSignInForm
      next={redirectTo}
      demoHours={options.adminDemo ? options.adminDemoHours : 0}
      initialError={error ? (errorMessages[error] ?? errorMessages.oauth) : undefined}
    />
  );
}
