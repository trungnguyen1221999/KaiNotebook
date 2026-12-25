"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { Spinner } from "@/components/ui/spinner";
import { startGuestSession } from "@/lib/auth/guest";

/** Signs a visitor in as a guest, so they can open a sample notebook without making an account, then comes back to /sample. */
export function SampleStart() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    startGuestSession("/sample")
      .then((to) => {
        router.replace(to);
        router.refresh();
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not open the sample. Please try again."));
  }, [router]);

  return (
    <main className="flex min-h-[calc(100svh-var(--site-bar-h))] flex-col items-center justify-center gap-3 px-6 text-center">
      {error ? (
        <>
          <p className="text-sm text-destructive">{error}</p>
          <Link href="/sign-in?next=/sample" className="text-sm font-medium underline underline-offset-4">
            Sign in instead
          </Link>
        </>
      ) : (
        <>
          <Spinner />
          <p className="text-sm text-muted-foreground">Opening the sample notebook…</p>
        </>
      )}
    </main>
  );
}
