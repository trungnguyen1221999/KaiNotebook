"use client";

import Link from "next/link";
import { AlertTriangle, Crown, Sparkles } from "lucide-react";

import { useBillingRedirect } from "@/components/billing/use-billing-redirect";
import { Button } from "@/components/ui/button";
import { buildPlans, describePlan, formatPrice, type Entitlements } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

// UTC, so the server and the browser print the same day.
const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDate = (iso: string | null) => (iso ? dateFormat.format(new Date(iso)) : null);

/** What the subscription is doing: renewing, ending, or failing to be paid. Null when there is nothing to say. */
function subscriptionNote(entitlements: Entitlements): { text: string; warning: boolean } | null {
  const sub = entitlements.subscription;
  if (!sub || entitlements.complimentary) return null;

  if (sub.status === "PastDue") {
    const until = formatDate(sub.graceEndsAt);
    return { text: `Your last payment didn’t go through. Update your card${until ? ` by ${until}` : ""} to keep Pro.`, warning: true };
  }
  if (sub.status === "Active") {
    const end = formatDate(sub.currentPeriodEnd);
    if (!end) return null;
    return { text: sub.cancelAtPeriodEnd ? `Your subscription ends on ${end}. You keep Pro until then.` : `Renews on ${end}.`, warning: false };
  }
  return null;
}

/** The current plan and what to do about it: pay for Pro, or manage the subscription (card, invoices, cancelling) at Stripe. */
export function PlanCard({ entitlements }: { entitlements: Entitlements }) {
  const plan = buildPlans(entitlements.plans)[entitlements.plan];
  const paid = entitlements.plan === "paid";
  const complimentary = entitlements.complimentary;
  const paymentsEnabled = entitlements.plans.paymentsEnabled;
  const { pending, checkout, portal } = useBillingRedirect();
  const note = subscriptionNote(entitlements);
  const status = complimentary ? "Complimentary" : entitlements.subscription?.status === "PastDue" ? "Payment failed" : entitlements.subscription?.cancelAtPeriodEnd ? "Ending" : "Active";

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
                  <span
                    className={cn(
                      "rounded-full px-2 text-xs leading-5 font-medium",
                      status === "Payment failed"
                        ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                    )}
                  >
                    {status}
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

        <p className="mt-4 text-sm text-muted-foreground">{describePlan(entitlements.plans[entitlements.plan])}</p>

        {note && (
          <p className={cn("mt-3 flex items-start gap-2 text-sm", note.warning ? "text-amber-700 dark:text-amber-400" : "text-foreground")}>
            {note.warning && <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
            {note.text}
          </p>
        )}
      </div>

      {(!paid || (entitlements.subscription && !complimentary)) && (
        <div className="flex flex-wrap items-center gap-2 border-t px-5 py-4 sm:px-6">
          {!paid ? (
            <>
              <Button className="rounded-lg" disabled={!paymentsEnabled || !entitlements.canUseAi || pending !== null} onClick={checkout}>
                <Sparkles data-icon="inline-start" />
                {!paymentsEnabled ? "Pro is coming soon" : pending === "checkout" ? "Opening checkout…" : `Upgrade to ${buildPlans(entitlements.plans).paid.name}`}
              </Button>
              <Button variant="ghost" nativeButton={false} render={<Link href="/dashboard/pricing" />} className="rounded-lg">
                Compare plans
              </Button>
            </>
          ) : (
            <Button variant="outline" className="rounded-lg" disabled={pending !== null} onClick={portal}>
              {pending === "portal" ? "Opening…" : "Manage billing"}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
