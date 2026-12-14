"use server";

import { requireUser } from "@/lib/auth/session";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

type Result = { ok: true; url: string } | { ok: false; error: string };

async function redirectTo(path: string, fallback: string): Promise<Result> {
  await requireUser("/dashboard/pricing");

  try {
    const res = await backendApi(path, { method: "POST" });
    const { url } = (await res.json()) as { url: string };
    return { ok: true, url };
  } catch (err) {
    console.error(`${path} failed`, err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : fallback };
  }
}

/** Starts paying for Pro: the backend makes the Stripe checkout and returns the page to send the user to. */
export async function startCheckout(): Promise<Result> {
  return redirectTo("/api/billing/checkout", "Couldn't start the payment. Please try again.");
}

/** Where the user manages their subscription (card, invoices, cancelling) at Stripe. */
export async function openBillingPortal(): Promise<Result> {
  return redirectTo("/api/billing/portal", "Couldn't open billing. Please try again.");
}

/** The user is back from Stripe: the backend reads the checkout so Pro is on straight away. */
export async function confirmCheckout(checkoutId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser("/dashboard/settings/billing");

  try {
    await backendApi("/api/billing/confirm", { method: "POST", body: JSON.stringify({ checkoutId }) });
    return { ok: true };
  } catch (err) {
    console.error("confirmCheckout failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "We couldn't confirm your payment yet. Refresh in a moment." };
  }
}
