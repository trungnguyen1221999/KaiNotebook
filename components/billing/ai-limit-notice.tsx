"use client";

import { Sparkles } from "lucide-react";

import { useBilling } from "@/components/billing/billing-provider";
import { Button } from "@/components/ui/button";
import { PLANS } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** Above the agent's composer once the plan's AI uses are gone. */
export function AiLimitNotice({ className }: { className?: string }) {
  const { entitlements, openUpgrade } = useBilling();
  if (!entitlements) return null;
  const free = entitlements.plan === "free";
  const resets = entitlements.ai.resetsAt ? dateFormat.format(new Date(entitlements.ai.resetsAt)) : null;

  return (
    <div
      role="status"
      className={cn("flex items-center gap-3 rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-2.5 pl-3", className)}
    >
      <Sparkles className="size-4 shrink-0 text-brand-accent" />
      <p className="min-w-0 flex-1 text-xs leading-snug">
        <span className="font-medium">AI is paused.</span>{" "}
        <span className="text-muted-foreground">
          {free
            ? `You've used all ${PLANS.free.aiLimit} free generations.`
            : `You've used this month's ${entitlements.ai.limit} generations${resets ? `; more on ${resets}` : ""}.`}
        </span>
      </p>
      <Button size="sm" className="shrink-0 rounded-lg" onClick={() => openUpgrade("ai")}>
        {free ? "Upgrade" : "Options"}
      </Button>
    </div>
  );
}
