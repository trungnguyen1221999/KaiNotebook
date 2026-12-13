"use client";

import { Sparkles } from "lucide-react";

import { useBilling } from "@/components/billing/billing-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** Above the agent's composer when AI can't be used: a guest has to sign in, or the plan's AI uses are gone. */
export function AiLimitNotice({ className }: { className?: string }) {
  const { entitlements, openUpgrade } = useBilling();
  if (!entitlements) return null;
  const resets = entitlements.ai.resetsAt ? dateFormat.format(new Date(entitlements.ai.resetsAt)) : null;

  return (
    <div
      role="status"
      className={cn("flex items-center gap-3 rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-2.5 pl-3", className)}
    >
      <Sparkles className="size-4 shrink-0 text-brand-accent" />
      <p className="min-w-0 flex-1 text-xs leading-snug">
        {entitlements.canUseAi ? (
          <>
            <span className="font-medium">AI is paused.</span>{" "}
            <span className="text-muted-foreground">
              You&apos;ve used all {entitlements.ai.limit} AI uses{resets ? `; more on ${resets}` : " for this period"}.
            </span>
          </>
        ) : (
          <>
            <span className="font-medium">Sign in to use AI.</span> <span className="text-muted-foreground">AI needs a Google account.</span>
          </>
        )}
      </p>
      <Button size="sm" className="shrink-0 rounded-lg" onClick={() => openUpgrade("ai")}>
        {entitlements.canUseAi ? "Upgrade" : "Sign in"}
      </Button>
    </div>
  );
}
