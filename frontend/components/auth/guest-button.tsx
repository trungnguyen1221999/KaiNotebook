"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";

import { startGuestSession } from "@/lib/auth/guest";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** Starts a guest session (see startGuestSession) and goes on to `next`. */
export function GuestButton({ next }: { next?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function continueAsGuest() {
    if (pending) return;
    setPending(true);
    setError(null);

    try {
      router.replace(await startGuestSession(next));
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
