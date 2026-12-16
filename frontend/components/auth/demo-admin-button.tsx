"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Presentation } from "lucide-react";

import { backendUrl, safeRedirect } from "@/lib/auth/constants";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

const FAILED = "Could not start the demo. Please try again.";

/**
 * Starts an admin demo: the backend makes a throwaway account (emails and keys hidden, deleted after a day) and this stores its session
 * the same way Google and guest sign-in do, as an HTTP-only cookie through our own /api/auth/session route.
 */
export function DemoAdminButton({ next }: { next?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startDemo() {
    if (pending) return;
    setPending(true);
    setError(null);

    try {
      const demoRes = await fetch(backendUrl("/api/auth/demo"), { method: "POST" });
      if (!demoRes.ok) {
        const message = await demoRes.json().catch(() => null);
        throw new Error(typeof message === "string" ? message : FAILED);
      }
      const { token } = await demoRes.json();

      const sessionRes = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, next }),
      });
      const data = await sessionRes.json().catch(() => ({}));
      if (!sessionRes.ok) throw new Error(data.message || FAILED);

      router.replace(data.redirectTo || safeRedirect(next));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : FAILED);
      setPending(false);
    }
  }

  return (
    <>
      <Button
        nativeButton
        type="button"
        variant="outline"
        size="lg"
        disabled={pending}
        onClick={startDemo}
        className="h-11 w-full gap-3 rounded-xl border-border/80 text-base font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md active:translate-y-0"
      >
        {pending ? (
          <Spinner />
        ) : (
          <span className="flex size-6 items-center justify-center rounded-full bg-muted">
            <Presentation className="size-3.5" />
          </span>
        )}
        Explore the admin demo
      </Button>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
    </>
  );
}
