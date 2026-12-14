"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, BookOpenText, CalendarClock, Check, Sparkles } from "lucide-react";

import { GoogleButton } from "@/components/auth/google-button";
import type { UpgradeReason } from "@/components/billing/billing-provider";
import { useBillingRedirect } from "@/components/billing/use-billing-redirect";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { buildPlans, describePlan, formatPrice, type Entitlements } from "@/lib/billing/plans";

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric" });

function copyFor(reason: UpgradeReason, e: Entitlements | null) {
  if (reason === "signin") {
    return {
      icon: Sparkles,
      title: "Sign in with Google to use AI",
      description: "AI, scheduled tasks and voice notes need a Google account. Everything you made as a guest stays with you.",
    };
  }
  if (reason === "notebooks") {
    return {
      icon: BookOpenText,
      title: "You've reached your notebook limit",
      description: "Upgrade to Pro for unlimited notebooks.",
    };
  }
  if (reason === "taskRuns") {
    const resets = e?.taskRuns.resetsAt ? ` Your runs come back on ${dateFormat.format(new Date(e.taskRuns.resetsAt))}.` : "";
    const pro = e?.plans.paid.taskRunsPerMonth;
    return {
      icon: CalendarClock,
      title: "You've used all your scheduled runs",
      description: `Your tasks are paused until then.${resets} ${pro === undefined ? "Upgrade to Pro for more runs." : pro === null ? "Pro has unlimited runs." : `Pro gives you ${pro} runs a month.`}`,
    };
  }
  if (reason === "ai") {
    const resets = e?.ai.resetsAt ? ` They come back on ${dateFormat.format(new Date(e.ai.resetsAt))}.` : "";
    return {
      icon: Sparkles,
      title: "You've used all your AI uses",
      description: `Pro has unlimited AI.${resets}`,
    };
  }
  return {
    icon: Sparkles,
    title: "Upgrade to Pro",
    description: e ? describePlan(e.plans.paid) : "Unlock higher limits.",
  };
}

/** Shown when a plan limit is hit, a guest asks for AI, or from "Upgrade" buttons. */
export function UpgradeDialog({
  open,
  reason,
  entitlements,
  onOpenChange,
}: {
  open: boolean;
  reason: UpgradeReason;
  entitlements: Entitlements | null;
  onOpenChange: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const copy = copyFor(reason, entitlements);
  const Icon = copy.icon;
  const pro = entitlements ? buildPlans(entitlements.plans).paid : null;
  const paymentsEnabled = entitlements?.plans.paymentsEnabled === true;
  const { pending, checkout } = useBillingRedirect();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        <div className="relative px-6 pt-7 pb-5">
          <span className="relative flex size-11 items-center justify-center rounded-2xl bg-brand shadow-lg shadow-brand/25">
            <Icon className="size-5 text-brand-foreground" />
          </span>
          <DialogTitle className="relative mt-4 text-lg font-semibold tracking-tight">{copy.title}</DialogTitle>
          <DialogDescription className="relative mt-1.5 text-sm text-muted-foreground">{copy.description}</DialogDescription>
        </div>

        {reason === "signin" ? (
          <div className="px-6 pb-6">
            <GoogleButton next={pathname} label="Sign in with Google" />
          </div>
        ) : (
          <>
            <ul className="space-y-2 px-6 text-sm">
              {pro?.features.map((f) => (
                <li key={f} className="flex items-center gap-2.5">
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
                    <Check className="size-2.5" strokeWidth={3} />
                  </span>
                  {f}
                </li>
              ))}
            </ul>

            <div className="space-y-3 px-6 pt-5 pb-5">
              <Button size="lg" className="w-full rounded-xl" disabled={!paymentsEnabled || pending !== null} onClick={checkout}>
                <Sparkles data-icon="inline-start" />
                {!paymentsEnabled || !pro
                  ? "Upgrades are coming soon"
                  : pending === "checkout"
                    ? "Opening checkout…"
                    : `Upgrade to ${pro.name} · ${formatPrice(pro.price, pro.currency)}/month`}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                nativeButton={false}
                render={<Link href="/dashboard/pricing" onClick={() => onOpenChange(false)} />}
              >
                Compare plans
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
