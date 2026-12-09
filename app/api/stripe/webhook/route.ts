import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";

import { syncCustomer } from "@/lib/billing/service";
import { stripe } from "@/lib/billing/stripe";

export const runtime = "nodejs";

/**
 * Stripe → subscriptions. Add this endpoint in Stripe (Developers → Webhooks)
 * at `${NEXT_PUBLIC_APP_URL}/api/stripe/webhook` with the events below, and set
 * STRIPE_WEBHOOK_SECRET. Locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.
 *
 * Every event just re-syncs the customer from Stripe, so duplicates and
 * out-of-order deliveries are harmless.
 */
const EVENTS = new Set<Stripe.Event.Type>([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
]);

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Stripe isn't configured." }, { status: 503 });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature." }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch (err) {
    console.warn("Stripe webhook signature check failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  if (!EVENTS.has(event.type)) return NextResponse.json({ received: true });

  const object = event.data.object as { customer?: string | { id: string } | null; client_reference_id?: string | null };
  const customer = typeof object.customer === "string" ? object.customer : object.customer?.id;
  if (!customer) return NextResponse.json({ received: true });

  try {
    await syncCustomer(customer, event.type === "checkout.session.completed" ? object.client_reference_id : null);
  } catch (err) {
    console.error("Stripe webhook sync failed", event.type, err);
    // A 500 makes Stripe retry later.
    return NextResponse.json({ error: "Sync failed." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
