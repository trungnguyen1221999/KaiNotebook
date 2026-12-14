"use client";

import Link from "next/link";
import { Check, Crown, Sparkles } from "lucide-react";

import { GoogleButton } from "@/components/auth/google-button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useBillingRedirect } from "@/components/billing/use-billing-redirect";
import { buildPlans, formatPrice, type Entitlements, type PlanId, type PlansConfig } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const ORDER: PlanId[] = ["free", "paid"];

/** The two plan cards, with the action that fits the user's current plan. */
export function PricingPlans({ entitlements }: { entitlements: Entitlements }) {
  const current = entitlements.plan;
  const guest = !entitlements.canUseAi;
  const plans = buildPlans(entitlements.plans);
  const paymentsEnabled = entitlements.plans.paymentsEnabled;
  const { pending, checkout, portal } = useBillingRedirect();

  return (
    <>
      <div className="mx-auto mt-12 grid max-w-3xl gap-5 md:grid-cols-2 md:items-stretch">
        {ORDER.map((id) => {
          const plan = plans[id];
          const featured = id === "paid";
          const isCurrent = current === id;

          let action: React.ReactNode = null;
          if (isCurrent && featured && entitlements.subscription && !entitlements.complimentary) {
            action = (
              <Button size="lg" variant="outline" className="w-full rounded-xl" disabled={pending !== null} onClick={portal}>
                {pending === "portal" ? "Opening…" : "Manage billing"}
              </Button>
            );
          } else if (isCurrent) {
            action = (
              <Button size="lg" variant="outline" className="w-full rounded-xl" disabled>
                <Check data-icon="inline-start" />
                {entitlements.complimentary ? "Included with your account" : "Current plan"}
              </Button>
            );
          } else if (featured) {
            action = (
              <Button
                size="lg"
                className="w-full rounded-xl bg-brand text-brand-foreground hover:opacity-95"
                disabled={!paymentsEnabled || guest || pending !== null}
                onClick={checkout}
              >
                <Sparkles data-icon="inline-start" />
                {!paymentsEnabled ? "Coming soon" : pending === "checkout" ? "Opening checkout…" : `Get ${plan.name}`}
              </Button>
            );
          } else {
            action = (
              <Button size="lg" variant="ghost" className="w-full rounded-xl" nativeButton={false} render={<Link href="/dashboard/settings/billing" />}>
                Manage in Billing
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
                  No limits
                </span>
              )}

              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">{plan.name}</h2>
                {isCurrent && <span className="rounded-full bg-muted px-2 text-xs leading-6 font-medium text-muted-foreground">Your plan</span>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>

              <div className="mt-6 flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight tabular-nums">{formatPrice(plan.price, plan.currency)}</span>
                <span className="text-sm text-muted-foreground">{plan.interval ? `/ ${plan.interval}` : "forever"}</span>
              </div>
              <p className="mt-1 h-5 text-xs text-muted-foreground">{featured ? "Billed monthly" : "No card needed"}</p>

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

      {guest && (
        <div className="mx-auto mt-8 max-w-sm space-y-3 text-center">
          <p className="text-sm text-muted-foreground">AI, scheduled tasks and subscribing need a Google account. Everything you made as a guest stays with you.</p>
          <GoogleButton next="/dashboard/pricing" label="Sign in with Google" />
        </div>
      )}
      {!paymentsEnabled && <p className="mt-6 text-center text-sm text-muted-foreground">Upgrades aren’t open yet. We’ll announce Pro soon.</p>}
    </>
  );
}

function buildFaq({ free, paid }: PlansConfig) {
  const freeAi =
    free.aiUsesPerMonth === null
      ? "Free has unlimited AI, so there is nothing to count."
      : `On Free you get ${free.aiUsesPerMonth} AI uses a month. They start over on the same day of the month your account was created.${paid.aiUsesPerMonth === null ? " Pro has unlimited AI, so there is nothing to count." : ""}`;
  const guestNotebooks = free.notebooks === null ? "as many notebooks as you like" : `up to ${free.notebooks} notebooks`;
  const runsPlan = (n: number | null) => (n === null ? "unlimited runs" : `${n} runs a month`);
  const runsAllowance = `Free includes ${runsPlan(free.taskRunsPerMonth)} and Pro ${runsPlan(paid.taskRunsPerMonth)}. Runs start over on the same day of the month your account was created, the same as AI uses.`;
  const backToFree = [
    "Nothing gets deleted. You can still open and edit every notebook",
    free.notebooks === null ? "" : `, you just can’t create new ones until you’re under ${free.notebooks}`,
    `. Your scheduled tasks stay too; they simply run until Free’s ${runsPlan(free.taskRunsPerMonth)} are used.`,
  ].join("");

  return [
    {
      q: "What counts as an AI use?",
      a: `A message to the AI agent in a notebook, an Explain on something you selected, or one voice-note session. A request that fails before the AI answers doesn’t count. Scheduled tasks don’t use your AI uses: they have their own allowance, explained below.`,
    },
    { q: "When do my AI uses come back?", a: freeAi },
    {
      q: "What is a scheduled task?",
      a: "A scheduled task is an AI job you set up once and it repeats: for example every morning at 8, it searches the web and YouTube for what you asked, writes the result into a notebook, and can email you when it finishes. You choose what it does, when it runs and where it writes.",
    },
    {
      q: "How are scheduled tasks counted?",
      a: `Each time a task runs counts as one run, whether it started on its schedule or you pressed Run now. ${runsAllowance} A run that fails isn’t counted. You can create several tasks; what your plan limits is how many times they run in total, not how many you have.`,
    },
    {
      q: "What happens when I’ve used all my runs?",
      a: "Your tasks pause: they skip their turns until your runs start over, and nothing is deleted or switched off. Run now tells you there are none left. You’ll see how many you’ve used, and when they come back, on the Scheduled tasks page and in Settings → Billing. Upgrading gives you more straight away.",
    },
    {
      q: "Do I need to sign in with Google?",
      a: `You can start as a guest and make ${guestNotebooks}. AI, scheduled tasks, voice notes and email notifications need a Google account. Sign in any time and everything you made as a guest comes with you.`,
    },
    {
      q: "Can I cancel anytime?",
      a: "Yep, anytime. Go to Settings → Billing and choose Manage billing, where you can cancel, change your card and see your invoices. You keep Pro until the period you already paid for runs out, and your notebooks are never deleted.",
    },
    {
      q: "What if a payment fails?",
      a: "Your card is tried again for a few days and you keep Pro meanwhile, with a note in Settings → Billing asking you to update your card. If it still doesn’t go through, you go back to Free. Nothing is deleted.",
    },
    { q: "What happens if I go back to Free?", a: backToFree },
  ];
}

export function PricingFaq({ plans }: { plans: PlansConfig }) {
  return (
    <section className="mx-auto mt-16 max-w-3xl">
      <h2 className="text-center text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Questions</h2>
      <Accordion className="mt-6">
        {buildFaq(plans).map(({ q, a }) => (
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
