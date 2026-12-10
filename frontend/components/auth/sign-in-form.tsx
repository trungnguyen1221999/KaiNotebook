"use client";

import Link from "next/link";
import { AlertCircle, UserRound } from "lucide-react";

import { GoogleButton } from "@/components/auth/google-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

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
        <Button
          nativeButton={false}
          variant="outline"
          size="lg"
          className="h-11 w-full gap-3 rounded-xl border-border/80 text-base font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-muted/60 hover:shadow-md active:translate-y-0"
          render={<Link href={next || "/dashboard"} />}
        >
          <span className="flex size-6 items-center justify-center rounded-full bg-muted">
            <UserRound className="size-3.5" />
          </span>
          Continue as guest
        </Button>
      </div>
    </div>
  );
}
