"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth/session";
import { isPaidPlan, type Entitlements } from "@/lib/billing/plans";
import * as service from "@/lib/billing/service";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const refresh = () => revalidatePath("/dashboard", "layout");

/** The current plan and usage, for refreshing the UI after a change. */
export async function getMyEntitlements(): Promise<Entitlements> {
  const user = await requireUser();
  return service.getEntitlements(user.id);
}

/** Starts Stripe Checkout for a paid plan; the browser goes to the returned URL. */
export async function startCheckout(plan: string): Promise<Result<{ url: string }>> {
  const user = await requireUser();
  if (!isPaidPlan(plan)) return { ok: false, error: "Choose the Monthly or Yearly plan." };
  return service.createCheckout(user, plan);
}

/** Opens Stripe's billing portal (payment method, invoices, cancel). */
export async function openBillingPortal(): Promise<Result<{ url: string }>> {
  const user = await requireUser();
  return service.createPortal(user.id);
}

export async function switchPlan(plan: string): Promise<Result> {
  const user = await requireUser();
  if (!isPaidPlan(plan)) return { ok: false, error: "Choose the Monthly or Yearly plan." };
  const result = await service.changePlan(user.id, plan);
  refresh();
  return result;
}

/** Cancels at the end of the paid period; the plan's features stay until then. */
export async function cancelSubscription(): Promise<Result> {
  const user = await requireUser();
  const result = await service.setCancelAtPeriodEnd(user.id, true);
  refresh();
  return result;
}

export async function resumeSubscription(): Promise<Result> {
  const user = await requireUser();
  const result = await service.setCancelAtPeriodEnd(user.id, false);
  refresh();
  return result;
}
