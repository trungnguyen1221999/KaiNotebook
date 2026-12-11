"use client";

import { AlertCircle } from "lucide-react";

import { GoogleButton } from "@/components/auth/google-button";
import { GuestButton } from "@/components/auth/guest-button";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function SignInForm({
  next,
  initialError,
}: {
  next?: string;
  initialError?: string;
}) {
  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="text-sm text-muted-foreground">Sign in to pick up where you left off.</p>
      </div>

      {initialError && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{initialError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-3">
        <GoogleButton next={next} />
        <GuestButton next={next} />
      </div>
    </div>
  );
}
