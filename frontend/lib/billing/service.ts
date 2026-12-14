import "server-only";

import { backendUrl } from "@/lib/auth/constants";
import { backendApi } from "@/lib/notebooks/api";
import type { Entitlements, PlansConfig } from "@/lib/billing/plans";

/** What the backend reports for the signed-in user (`GET /api/users/me/entitlements`); the plan comes as "Free" or "Paid". */
type EntitlementsApiDto = Omit<Entitlements, "plan"> & { plan: "Free" | "Paid" };

/** The signed-in user's plan, what it allows and how much of it they have used. The backend enforces every limit. */
export async function getEntitlements(): Promise<Entitlements> {
  const dto: EntitlementsApiDto = await (await backendApi("/api/users/me/entitlements")).json();
  return { ...dto, plan: dto.plan === "Paid" ? "paid" : "free" };
}

/** The plans' limits and price for the public pages (`GET /api/plans`, no sign-in needed); null if the backend can't be reached. */
export async function getPlans(): Promise<PlansConfig | null> {
  try {
    const res = await fetch(backendUrl("/api/plans"), { next: { revalidate: 60 } });
    return res.ok ? ((await res.json()) as PlansConfig) : null;
  } catch {
    return null;
  }
}
