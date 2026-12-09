"use client";

import Link from "next/link";
import { ArrowRight, Check, Cloud, Crown, Database, KeyRound, Sparkles } from "lucide-react";

import { useCheckout } from "@/components/billing/use-checkout";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { PLANS, YEARLY_SAVINGS, formatPrice, type Entitlements, type PlanId } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const ORDER: PlanId[] = ["free", "monthly", "yearly"];

/** The three plan cards, with the action that fits the user's current plan. */
export function PricingPlans({ entitlements }: { entitlements: Entitlements }) {
  const { pendingPlan, pending, error, checkout, switchTo } = useCheckout();
  const current = entitlements.plan;

  return (
    <>
      <div className="mx-auto mt-12 grid max-w-5xl gap-5 md:grid-cols-3 md:items-stretch">
        {ORDER.map((id) => {
          const plan = PLANS[id];
          const featured = id === "yearly";
          const isCurrent = current === id;
          const monthlyEquivalent = plan.interval === "year" ? plan.price / 12 : null;

          let action: React.ReactNode;
          if (isCurrent) {
            action = (
              <Button size="lg" variant="outline" className="w-full rounded-xl" disabled>
                <Check data-icon="inline-start" />
                Current plan
              </Button>
            );
          } else if (id === "free") {
            action = current === "free" ? null : (
              <Button size="lg" variant="ghost" className="w-full rounded-xl" nativeButton={false} render={<Link href="/dashboard/settings/billing" />}>
                Manage in Billing
              </Button>
            );
          } else if (entitlements.complimentary) {
            action = null;
          } else {
            const paid = id;
            action = (
              <Button
                size="lg"
                variant={featured ? "default" : "outline"}
                className={cn("w-full rounded-xl", featured && "bg-brand text-brand-foreground hover:opacity-95")}
                disabled={pending || !entitlements.billingEnabled}
                onClick={() => (current === "free" ? checkout(paid) : switchTo(paid))}
              >
                {pendingPlan === paid ? <Spinner data-icon="inline-start" /> : featured ? <Sparkles data-icon="inline-start" /> : null}
                {current === "free" ? `Get ${plan.name}` : `Switch to ${plan.name}`}
              </Button>
            );
          }

          return (
            <div
              key={id}
              className={cn(
                "relative flex flex-col rounded-3xl border bg-card p-6",
                featured && "border-transparent shadow-xl shadow-brand/10 ring-2 ring-brand-accent md:-my-3 md:py-9",
              )}
            >
              {featured && (
                <span className="absolute -top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-brand px-3 py-1 text-xs font-medium whitespace-nowrap text-brand-foreground shadow-md">
                  <Crown className="size-3.5" />
                  Best value · Save {YEARLY_SAVINGS}%
                </span>
              )}

              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">{plan.name}</h2>
                {isCurrent && <span className="rounded-full bg-muted px-2 text-xs leading-6 font-medium text-muted-foreground">Your plan</span>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>

              <div className="mt-6 flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight tabular-nums">{formatPrice(plan.price)}</span>
                <span className="text-sm text-muted-foreground">{plan.interval ? `/ ${plan.interval}` : "forever"}</span>
              </div>
              <p className="mt-1 h-5 text-xs text-muted-foreground">
                {monthlyEquivalent ? `Just ${formatPrice(Math.floor(monthlyEquivalent * 100) / 100)} a month, billed yearly` : id === "monthly" ? "Billed monthly" : "No card needed"}
              </p>

              <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full",
                        featured ? "bg-brand text-brand-foreground" : "bg-muted text-foreground",
                      )}
                    >
                      <Check className="size-2.5" strokeWidth={3} />
                    </span>
                    {f}
                  </li>
                ))}
              </ul>

              {action && <div className="mt-8">{action}</div>}
            </div>
          );
        })}
      </div>

      {error && <p className="mt-6 text-center text-sm text-destructive">{error}</p>}
      {!entitlements.billingEnabled && (
        <p className="mt-6 text-center text-sm text-muted-foreground">Payments aren’t set up on this server yet, so upgrades are unavailable.</p>
      )}

      <ConnectCallout entitlements={entitlements} />
    </>
  );
}

/** CloudHike Connect: the free way past the platform's limits. */
function ConnectCallout({ entitlements }: { entitlements: Entitlements }) {
  const connected = entitlements.ownBackend.ai || entitlements.ownBackend.data;
  const points = [
    { icon: Database, text: "Unlimited notebooks on your own database" },
    { icon: KeyRound, text: "AI on your own key, billed to your CloudHike credits" },
    { icon: Cloud, text: "Your data, in your account, always" },
  ];
  return (
    <section className="mx-auto mt-16 max-w-5xl overflow-hidden rounded-3xl border bg-gradient-to-br from-muted/60 to-background">
      <div className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1.2fr_1fr] md:items-center">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-background px-2.5 py-1 text-xs font-medium ring-1 ring-border">
            <Cloud className="size-3.5 text-brand-accent" />
            CloudHike Connect
          </p>
          <h2 className="mt-3 text-xl font-semibold tracking-tight">Bring your own backend, skip the limits</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            On any plan, connect your CloudHike.dev workspace and your notebooks, files and AI run on your own backend. The platform’s
            notebook and AI limits don’t apply to what runs there.
          </p>
          <Button className="mt-5 rounded-xl" variant={connected ? "outline" : "default"} nativeButton={false} render={<Link href="/dashboard/settings/connect" />}>
            {connected ? "Manage your backend" : "Connect your backend"}
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
        <ul className="space-y-3">
          {points.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 rounded-xl bg-background/80 p-3 text-sm ring-1 ring-border">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10">
                <Icon className="size-4 text-brand-accent" />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const FAQ = [
  {
    q: "What counts as an AI generation?",
    a: "One “generation” = one ask: a message to the agent in a notebook or on the dashboard, or one scheduled task doing its thing. If a request fails before it even gets started, we don't charge you for the attempt.",
  },
  {
    q: "When do AI generations reset?",
    a: "On paid plans, your allowance tops back up on the 1st of every month (UTC). The Free plan gives you 5 generations total, forever, just to kick the tires.",
  },
  {
    q: "Can I cancel anytime?",
    a: "Yep, anytime. Head to Settings → Billing, hit cancel, and you keep your plan until the period you already paid for runs out. Your notebooks are never deleted — we're not monsters.",
  },
  {
    q: "What happens to my notebooks if I go back to Free?",
    a: "Nothing gets deleted. You can still open and edit every notebook you've got — you just can't create new ones until you're back under the Free plan's 2-notebook limit.",
  },
  {
    q: "How does CloudHike Connect remove limits?",
    a: "Once you connect it, your notebooks live in your own CloudHike database and the AI runs on your own CloudHike key, billed straight to your account. Since it's your database and your key, we've got no reason to put a ceiling on it.",
  },
];

export function PricingFaq() {
  return (
    <section className="mx-auto mt-16 max-w-3xl">
      <h2 className="text-center text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Questions</h2>
      <Accordion className="mt-6">
        {FAQ.map(({ q, a }) => (
          <AccordionItem key={q} value={q}>
            <AccordionTrigger>{q}</AccordionTrigger>
            <AccordionContent>
              <p className="text-muted-foreground">{a}</p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
