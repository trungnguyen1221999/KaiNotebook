import Link from "next/link";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buildPlans, formatPrice, type PlanId, type PlansConfig } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const ORDER: PlanId[] = ["free", "paid"];

// Signed-out visitors start at the sign-in page (which also offers "Continue as guest").
export function LandingPricing({ signedIn, plans: config }: { signedIn: boolean; plans: PlansConfig }) {
  const plans = buildPlans(config);
  return (
    <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-2">
      {ORDER.map((id) => {
        const plan = plans[id];
        const featured = id === "paid";
        const href = !signedIn ? "/sign-in" : id === "free" ? "/dashboard" : "/dashboard/pricing";
        return (
          <article
            key={id}
            className={cn(
              "relative flex flex-col rounded-3xl border bg-card p-6",
              featured && "border-transparent shadow-2xl shadow-brand/15 ring-2 ring-brand-accent",
            )}
          >
            {featured && (
              <span className="absolute -top-3 left-6 rounded-full bg-brand px-3 py-1 text-sm font-medium text-brand-foreground shadow">
                No limits
              </span>
            )}
            <h3 className="font-semibold">{plan.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>
            <p className="mt-6 flex items-baseline gap-1">
              <span className="text-4xl font-semibold tracking-tight tabular-nums">{formatPrice(plan.price, plan.currency)}</span>
              <span className="text-sm text-muted-foreground">{plan.interval ? `/ ${plan.interval}` : "forever"}</span>
            </p>
            <ul className="mt-6 flex-1 space-y-2.5 text-sm">
              {plan.features.map((f) => (
                <li key={f} className="flex gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-brand-accent" />
                  {f}
                </li>
              ))}
            </ul>
            <Button
              nativeButton={false}
              variant={featured ? "default" : "outline"}
              render={<Link href={href} />}
              className="mt-8 h-10 w-full rounded-xl"
            >
              {id === "free" ? (signedIn ? "Open dashboard" : "Get started") : `Get ${plan.name}`}
            </Button>
          </article>
        );
      })}
    </div>
  );
}
