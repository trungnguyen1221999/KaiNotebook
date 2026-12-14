import type { Metadata } from "next";

import { PricingFaq, PricingPlans } from "@/components/billing/pricing-plans";
import { SearchParamToast } from "@/components/billing/search-param-toast";
import { requireUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/billing/service";
import { describePlan } from "@/lib/billing/plans";

export const metadata: Metadata = { title: "Pricing · Kai NoteBook" };

export default async function PricingPage() {
  await requireUser("/dashboard/pricing");
  const entitlements = await getEntitlements();

  return (
    <main className="relative mx-auto max-w-6xl px-4 pt-12 pb-20 sm:px-6 sm:pt-16">
      <SearchParamToast param="checkout" toasts={{ cancelled: { title: "Checkout cancelled", description: "You weren't charged." } }} />

      <section className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-medium text-brand-accent">Pricing</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Simple plans for every notebook</h1>
        <p className="mt-3 text-muted-foreground text-pretty">Start free. Go Pro for {describePlan(entitlements.plans.paid).replace(/^U/, "u")}</p>
      </section>

      <PricingPlans entitlements={entitlements} />
      <PricingFaq plans={entitlements.plans} />
    </main>
  );
}
