"use client";

import { AlertCircle } from "lucide-react";

import { DemoAdminButton } from "@/components/auth/demo-admin-button";
import { GoogleButton } from "@/components/auth/google-button";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function AdminSignInForm({ next, demoHours, initialError }: { next: string; demoHours: number; initialError?: string }) {
  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Admin console</h1>
        <p className="text-sm text-muted-foreground">Revenue, users, templates and live traffic.</p>
      </div>

      {initialError && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{initialError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <GoogleButton next={next} />
        <p className="text-center text-xs text-muted-foreground">Admin accounts only.</p>
      </div>

      {demoHours > 0 && (
        <>
          <div className="flex items-center gap-3 text-xs text-muted-foreground" role="separator">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <div className="space-y-2">
            <DemoAdminButton next={next} />
            <p className="text-center text-xs text-muted-foreground">
              Look around and try things out. Emails and keys are hidden, and everything you make is deleted after {demoHours} hours.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
