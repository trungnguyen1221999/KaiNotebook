"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { toast } from "@/components/ui/toast";
import { startCheckout, switchPlan } from "@/lib/billing/actions";
import type { PaidPlanId } from "@/lib/billing/plans";

/** Starts Stripe Checkout (free users) or switches a live subscription to another plan. */
export function useCheckout() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pendingPlan, setPendingPlan] = useState<PaidPlanId | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (plan: PaidPlanId, action: () => Promise<void>) => {
    setError(null);
    setPendingPlan(plan);
    startTransition(async () => {
      try {
        await action();
      } finally {
        setPendingPlan(null);
      }
    });
  };

  return {
    pending,
    pendingPlan,
    error,
    checkout: (plan: PaidPlanId) =>
      run(plan, async () => {
        const result = await startCheckout(plan);
        if (!result.ok) return setError(result.error);
        // Off to Stripe; keep the spinner while the page leaves (but not forever, e.g. after Back).
        window.location.assign(result.url);
        await new Promise((resolve) => setTimeout(resolve, 8_000));
      }),
    switchTo: (plan: PaidPlanId, onDone?: () => void) =>
      run(plan, async () => {
        const result = await switchPlan(plan);
        if (!result.ok) return setError(result.error);
        toast.add({ title: `You're on the ${plan === "yearly" ? "Yearly" : "Monthly"} plan`, type: "success" });
        router.refresh();
        onDone?.();
      }),
  };
}
