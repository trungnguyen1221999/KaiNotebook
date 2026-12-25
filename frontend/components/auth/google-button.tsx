"use client";

import { useState } from "react";

import { GUEST_TOKEN_STORAGE_KEY, backendUrl } from "@/lib/auth/constants";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.96 10.96 0 0 0 12 1 11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38z"
      />
    </svg>
  );
}

export function GoogleButton({ next, label = "Continue with Google" }: { next?: string; label?: string }) {
  const [pending, setPending] = useState(false);

  return (
    <a
      href="#"
      onClick={(e) => {
        e.preventDefault();
        if (pending) return;
        setPending(true);

        const params = new URLSearchParams();
        const guestToken = window.localStorage.getItem(GUEST_TOKEN_STORAGE_KEY);
        if (guestToken) params.set("guestToken", guestToken);
        if (next) params.set("next", next);
        // The backend sends the sign-in back to the site it started from (it only accepts origins on its allowed list).
        params.set("origin", window.location.origin);

        window.location.href = backendUrl(`/api/auth/google/login?${params}`);
      }}
      aria-disabled={pending}
      className={cn(
        buttonVariants({ size: "lg" }),
        "h-11 w-full gap-3 rounded-xl text-base font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/20 active:translate-y-0",
        pending && "pointer-events-none opacity-70",
      )}
    >
      {pending ? (
        <Spinner />
      ) : (
        <span className="flex size-6 items-center justify-center rounded-full bg-white shadow-sm">
          <GoogleIcon />
        </span>
      )}
      {label}
    </a>
  );
}
