"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpenText, Check, Cloud, Sparkles } from "lucide-react";

import type { UpgradeReason } from "@/components/billing/billing-provider";
import { useCheckout } from "@/components/billing/use-checkout";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { PLANS, YEARLY_SAVINGS, formatPrice, type Entitlements, type PaidPlanId } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric" });

function copyFor(reason: UpgradeReason, e: Entitlements | null) {
  const plan = e?.plan ?? "free";
  if (reason === "notebooks") {
    return {
      icon: BookOpenText,
      title: `The Free plan includes ${PLANS.free.notebookLimit} notebooks`,
      description: "Upgrade for unlimited notebooks, or connect your own CloudHike backend to store as many as you like.",
    };
  }
  if (reason === "ai") {
    if (plan === "free") {
      return {
        icon: Sparkles,
        title: `You've used your ${PLANS.free.aiLimit} free AI generations`,
        description: "AI features are paused on the Free plan. Upgrade to keep writing with the agent every month.",
      };
    }
    const resets = e?.ai.resetsAt ? ` They reset on ${dateFormat.format(new Date(e.ai.resetsAt))}.` : "";
    return {
      icon: Sparkles,
      title: "You've used this month's AI generations",
      description: `Your ${PLANS[plan].name} plan includes ${PLANS[plan].aiLimit} a month.${resets}`,
    };
  }
  return {
    icon: Sparkles,
    title: "Upgrade your notebook",
    description: "Unlimited notebooks and a monthly AI allowance for writing, research and scheduled tasks.",
  };
}

/** Shown when a plan limit is hit (or from "Upgrade" buttons). */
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
  const plan = entitlements?.plan ?? "free";
  const [choice, setChoice] = useState<PaidPlanId>("yearly");
  const { pending, error, checkout, switchTo } = useCheckout();
  const copy = copyFor(reason, entitlements);
  const Icon = copy.icon;
  const billing = entitlements?.billingEnabled ?? false;

  // Paid users can only move up to Yearly from here.
  const options: PaidPlanId[] = plan === "free" ? ["yearly", "monthly"] : plan === "monthly" ? ["yearly"] : [];
  const selected = options.includes(choice) ? choice : options[0];

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        <div className="relative px-6 pt-7 pb-5">
          <span className="relative flex size-11 items-center justify-center rounded-2xl bg-brand shadow-lg shadow-brand/25">
            <Icon className="size-5 text-brand-foreground" />
          </span>
          <DialogTitle className="relative mt-4 text-lg font-semibold tracking-tight">{copy.title}</DialogTitle>
          <DialogDescription className="relative mt-1.5 text-sm text-muted-foreground">{copy.description}</DialogDescription>
        </div>

        {selected && (
          <div className="space-y-2 px-6" role="radiogroup" aria-label="Plan">
            {options.map((id) => {
              const p = PLANS[id];
              const active = selected === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setChoice(id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active ? "border-brand-accent bg-brand-accent/5 ring-1 ring-brand-accent" : "hover:bg-muted/50",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full border",
                      active ? "border-brand bg-brand text-brand-foreground" : "border-muted-foreground/40",
                    )}
                  >
                    {active && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      {p.name}
                      {id === "yearly" && (
                        <span className="rounded-full bg-emerald-500/10 px-1.5 text-[11px] leading-5 font-medium text-emerald-700 dark:text-emerald-400">
                          Best value · Save {YEARLY_SAVINGS}%
                        </span>
                      )}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Unlimited notebooks · {p.aiLimit} AI pages / month
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-sm font-semibold tabular-nums">{formatPrice(p.price)}</span>
                    <span className="block text-[11px] text-muted-foreground">/{p.interval}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="space-y-3 px-6 pt-4 pb-5">
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!billing && selected && <p className="text-xs text-muted-foreground">Payments aren’t set up on this server yet.</p>}
          {selected && (
            <Button
              size="lg"
              className="w-full rounded-xl"
              disabled={pending || !billing}
              onClick={() => (plan === "free" ? checkout(selected) : switchTo(selected, () => onOpenChange(false)))}
            >
              {pending ? <Spinner data-icon="inline-start" /> : <Sparkles data-icon="inline-start" />}
              {plan === "free" ? `Upgrade to ${PLANS[selected].name}` : `Switch to ${PLANS[selected].name}`}
            </Button>
          )}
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

        <Link
          href="/dashboard/settings/connect"
          onClick={() => onOpenChange(false)}
          className="group flex items-start gap-3 border-t bg-muted/40 px-6 py-4 outline-none transition-colors hover:bg-muted/70 focus-visible:bg-muted/70"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background ring-1 ring-border">
            <Cloud className="size-4 text-brand-accent" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Or bring your own backend</span>
            <span className="block text-xs text-muted-foreground">
              Connect CloudHike to run notebooks and AI on your own account, without platform limits.
            </span>
          </span>
          <ArrowRight className="mt-1 size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </Link>
      </DialogContent>
    </Dialog>
  );
}
