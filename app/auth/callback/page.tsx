"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Logo } from "@/components/auth/logo";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/**
 * Landing page after Google sign-in. CloudHike puts the token in the URL fragment
 * (never sent to servers or logs); we hand it to our API, which verifies it and
 * stores it in an HTTP-only cookie.
 */
export default function AuthCallbackPage() {
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const token = hash.get("token");
    const hashError = hash.get("error");
    const state = query.get("state");
    const next = query.get("next") ?? undefined;

    // Remove the token from the address bar and history immediately.
    window.history.replaceState(null, "", window.location.pathname);

    if (hashError || !token || !state) {
      // One-time read of the callback URL on mount; there is nothing to subscribe to.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("Google sign-in was not completed. Please try again.");
      return;
    }

    fetch("/api/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, state, next }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || "Sign-in failed. Please try again.");
        window.location.replace(data.redirectTo || "/dashboard");
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-8 bg-background px-4">
      <Logo />
      {error ? (
        <div className="w-full max-w-sm space-y-5 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertCircle className="size-6" />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold">Sign-in failed</h1>
            <p className="text-sm text-muted-foreground">{error}</p>
          </div>
          <Link href="/sign-in" className={buttonVariants({ size: "lg", className: "h-10 w-full" })}>
            Back to sign in
          </Link>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <Spinner /> Signing you in…
        </div>
      )}
    </main>
  );
}
