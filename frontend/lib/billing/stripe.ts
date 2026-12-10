import "server-only";

import Stripe from "stripe";

import type { PaidPlanId } from "@/lib/billing/plans";

/**
 * Stripe, for subscriptions. Create two recurring Prices in Stripe (Monthly
 * $5/month and Yearly $39.99/year) and set their ids below. The webhook
 * (`/api/stripe/webhook`) keeps `subscriptions` in step with Stripe.
 */

let client: Stripe | null = null;

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("STRIPE_SECRET_KEY must be set.");
  client ??= new Stripe(key, { appInfo: { name: "Kai NoteBook" } });
  return client;
}

export function priceIdOf(plan: PaidPlanId): string | null {
  const id = (plan === "monthly" ? process.env.STRIPE_PRICE_MONTHLY : process.env.STRIPE_PRICE_YEARLY)?.trim();
  return id || null;
}

/** Checkout works: a secret key and both prices are set. */
export const billingEnabled = () => !!process.env.STRIPE_SECRET_KEY?.trim() && !!priceIdOf("monthly") && !!priceIdOf("yearly");

/** The plan a Stripe price belongs to: by configured id first, then by its billing interval. */
export function planOfPrice(price: Stripe.Price | null | undefined): PaidPlanId | null {
  if (!price) return null;
  if (price.id === priceIdOf("monthly")) return "monthly";
  if (price.id === priceIdOf("yearly")) return "yearly";
  if (price.recurring?.interval === "month") return "monthly";
  if (price.recurring?.interval === "year") return "yearly";
  return null;
}
