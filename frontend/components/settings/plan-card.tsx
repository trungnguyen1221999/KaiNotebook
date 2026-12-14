import Link from "next/link";
import { Crown, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buildPlans, describePlan, formatPrice, type Entitlements } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

/** The current plan and what to do about it. Managing a subscription (payment method, cancelling) comes with payments. */
export function PlanCard({ entitlements }: { entitlements: Entitlements }) {
  const plan = buildPlans(entitlements.plans)[entitlements.plan];
  const paid = entitlements.plan === "paid";
  const complimentary = entitlements.complimentary;

  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className={cn("relative px-5 pt-5 pb-5 sm:px-6", paid && "bg-brand-accent/[0.06]")}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "flex size-11 items-center justify-center rounded-2xl",
                paid ? "bg-brand text-brand-foreground shadow-lg shadow-brand/20" : "bg-muted",
              )}
            >
              {paid ? <Crown className="size-5" /> : <Sparkles className="size-5 text-muted-foreground" />}
            </span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Current plan</p>
              <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                {plan.name}
                {paid && (
                  <span className="rounded-full bg-emerald-500/10 px-2 text-xs leading-5 font-medium text-emerald-700 dark:text-emerald-400">
                    {complimentary ? "Complimentary" : "Active"}
                  </span>
                )}
              </h2>
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-semibold tracking-tight tabular-nums">{complimentary ? "Free" : formatPrice(plan.price, plan.currency)}</p>
            <p className="text-xs text-muted-foreground">{complimentary ? "complimentary access" : plan.interval ? `per ${plan.interval}` : "forever"}</p>
          </div>
        </div>

        <p className="mt-4 text-sm text-muted-foreground">
          {describePlan(entitlements.plans[entitlements.plan])}
        </p>
      </div>

      {!paid && (
        <div className="flex flex-wrap items-center gap-2 border-t px-5 py-4 sm:px-6">
          <Button nativeButton={false} render={<Link href="/dashboard/pricing" />} className="rounded-lg">
            <Sparkles data-icon="inline-start" />
            See Pro
          </Button>
        </div>
      )}
    </section>
  );
}
