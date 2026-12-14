"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";

import { GUEST_TOKEN_STORAGE_KEY, backendUrl, safeRedirect } from "@/lib/auth/constants";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/**
 * Reclaims the visitor's existing guest account (if localStorage has one) or
 * creates a brand new one, then stores the session the same way Google
 * sign-in does — through our own /api/auth/session route, as an HTTP-only cookie.
 */
export function GuestButton({ next }: { next?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function continueAsGuest() {
    if (pending) return;
    setPending(true);
    setError(null);

    try {
      const existingGuestToken = window.localStorage.getItem(GUEST_TOKEN_STORAGE_KEY);
      const guestRes = await fetch(backendUrl("/api/auth/guest"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(existingGuestToken),
      });
      if (!guestRes.ok) {
        // 429: too many guest accounts from this network; the backend's message says so.
        const message = guestRes.status === 429 ? await guestRes.json().catch(() => null) : null;
        throw new Error(typeof message === "string" ? message : "Could not continue as guest. Please try again.");
      }
      const { token, guestToken } = await guestRes.json();

      if (guestToken) window.localStorage.setItem(GUEST_TOKEN_STORAGE_KEY, guestToken);

      const sessionRes = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, next }),
      });
      const data = await sessionRes.json().catch(() => ({}));
      if (!sessionRes.ok) throw new Error(data.message || "Could not continue as guest. Please try again.");

      router.replace(data.redirectTo || safeRedirect(next));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not continue as guest. Please try again.");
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
        onClick={continueAsGuest}
        className="h-11 w-full gap-3 rounded-xl border-border/80 text-base font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md active:translate-y-0"
      >
        {pending ? (
          <Spinner />
        ) : (
          <span className="flex size-6 items-center justify-center rounded-full bg-muted">
            <UserRound className="size-3.5" />
          </span>
        )}
        Continue as guest
      </Button>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
    </>
  );
}
