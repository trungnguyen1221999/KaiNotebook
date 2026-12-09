"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CreditCard, Crown, RotateCcw, Sparkles, TriangleAlert } from "lucide-react";

import { useCheckout } from "@/components/billing/use-checkout";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { cancelSubscription, openBillingPortal, resumeSubscription } from "@/lib/billing/actions";
import { PLANS, YEARLY_SAVINGS, formatPrice, type Entitlements } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });

/** The current plan with everything you can do about it: upgrade, switch, manage, cancel or resume. */
export function PlanCard({ entitlements }: { entitlements: Entitlements }) {
  const router = useRouter();
  const plan = PLANS[entitlements.plan];
  const paid = entitlements.plan !== "free";
  const complimentary = entitlements.complimentary;
  const other = entitlements.plan === "monthly" ? "yearly" : "monthly";
  const periodEnd = entitlements.periodEnd ? dateFormat.format(new Date(entitlements.periodEnd)) : null;
  const pastDue = entitlements.status === "past_due";

  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"portal" | "resume" | "cancel" | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const checkout = useCheckout();

  type Outcome = { ok: boolean; error?: string; url?: string };
  const run = (kind: "portal" | "resume" | "cancel", fn: () => Promise<Outcome>, success?: string) => {
    setBusy(kind);
    start(async () => {
      const result: Outcome = await fn().catch(() => ({ ok: false, error: "Something went wrong. Please try again." }));
      if (!result.ok) {
        setBusy(null);
        toast.add({ title: result.error ?? "Something went wrong.", type: "error" });
        return;
      }
      if (result.url) return window.location.assign(result.url);
      setBusy(null);
      setConfirmCancel(false);
      if (success) toast.add({ title: success, type: "success" });
      router.refresh();
    });
  };

  let status: { label: string; tone: "green" | "amber" | "muted" };
  if (!paid) status = { label: "Free", tone: "muted" };
  else if (complimentary) status = { label: "Complimentary", tone: "green" };
  else if (pastDue) status = { label: "Payment failed", tone: "amber" };
  else if (entitlements.cancelAtPeriodEnd) status = { label: "Cancels soon", tone: "amber" };
  else status = { label: entitlements.status === "trialing" ? "Trial" : "Active", tone: "green" };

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
                <span
                  className={cn(
                    "rounded-full px-2 text-xs leading-5 font-medium",
                    status.tone === "green" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                    status.tone === "amber" && "bg-amber-500/10 text-amber-700 dark:text-amber-400",
                    status.tone === "muted" && "bg-muted text-muted-foreground",
                  )}
                >
                  {status.label}
                </span>
              </h2>
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-semibold tracking-tight tabular-nums">{complimentary ? "Free" : formatPrice(plan.price)}</p>
            <p className="text-xs text-muted-foreground">{complimentary ? "complimentary access" : plan.interval ? `per ${plan.interval}` : "forever"}</p>
          </div>
        </div>

        <p className="mt-4 text-sm text-muted-foreground">
          {complimentary
            ? "Full premium access with unlimited notebooks and AI generations."
            : !paid
            ? `${PLANS.free.notebookLimit} notebooks and ${PLANS.free.aiLimit} AI generations to try things out.`
            : entitlements.cancelAtPeriodEnd
              ? `Your plan ends on ${periodEnd ?? "the end of this period"}. You keep everything until then.`
              : periodEnd
                ? `Renews on ${periodEnd}. Unlimited notebooks and ${plan.aiLimit} AI generations a month.`
                : `Unlimited notebooks and ${plan.aiLimit} AI generations a month.`}
        </p>

        {pastDue && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2.5 text-sm text-amber-800 dark:text-amber-300">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            Your last payment didn’t go through. Update your payment method to keep your plan.
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t px-5 py-4 sm:px-6">
        {!paid ? (
          <>
            <Button nativeButton={false} render={<Link href="/dashboard/pricing" />} className="rounded-lg">
              <Sparkles data-icon="inline-start" />
              Upgrade plan
            </Button>
            {entitlements.status && (
              <Button variant="outline" disabled={pending} onClick={() => run("portal", openBillingPortal)}>
                {busy === "portal" ? <Spinner data-icon="inline-start" /> : <CreditCard data-icon="inline-start" />}
                Billing history
              </Button>
            )}
          </>
        ) : complimentary ? (
          <p className="text-sm text-muted-foreground">Premium access is complimentary for this account.</p>
        ) : (
          <>
            <Button variant={pastDue ? "default" : "outline"} disabled={pending} onClick={() => run("portal", openBillingPortal)}>
              {busy === "portal" ? <Spinner data-icon="inline-start" /> : <CreditCard data-icon="inline-start" />}
              {pastDue ? "Update payment method" : "Manage billing"}
            </Button>
            {!entitlements.cancelAtPeriodEnd && (
              <Button variant="outline" disabled={checkout.pending || pending} onClick={() => checkout.switchTo(other)}>
                {checkout.pending && <Spinner data-icon="inline-start" />}
                {other === "yearly" ? `Switch to Yearly · save ${YEARLY_SAVINGS}%` : "Switch to Monthly"}
              </Button>
            )}
            <span className="flex-1" />
            {entitlements.cancelAtPeriodEnd ? (
              <Button disabled={pending} onClick={() => run("resume", resumeSubscription, "Your plan will renew as usual")}>
                {busy === "resume" ? <Spinner data-icon="inline-start" /> : <RotateCcw data-icon="inline-start" />}
                Resume plan
              </Button>
            ) : (
              <Button variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={pending} onClick={() => setConfirmCancel(true)}>
                Cancel plan
              </Button>
            )}
          </>
        )}
      </div>
      {checkout.error && <p className="px-5 pb-4 text-sm text-destructive sm:px-6">{checkout.error}</p>}

      <AlertDialog open={confirmCancel} onOpenChange={(open) => !pending && setConfirmCancel(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel your {plan.name} plan?</AlertDialogTitle>
            <AlertDialogDescription>
              You’ll keep unlimited notebooks and your AI allowance until {periodEnd ?? "the end of this billing period"}. After that you
              move to Free: your notebooks stay, but you can’t create more than {PLANS.free.notebookLimit} or use more AI.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep plan</AlertDialogCancel>
            <Button variant="destructive" disabled={pending} onClick={() => run("cancel", cancelSubscription, "Your plan will end at the close of this period")}>
              {busy === "cancel" && <Spinner data-icon="inline-start" />}
              Cancel plan
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
