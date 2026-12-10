import { redirect } from "next/navigation";

// Account creation now happens through Google sign-in, so this route just
// forwards visitors to /sign-in (preserving `next`) instead of its own form.
export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  redirect(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
}
