import "server-only";

import { backendApi } from "@/lib/notebooks/api";
import type { Entitlements } from "@/lib/billing/plans";

/** What the backend reports for the signed-in user (`GET /api/users/me/entitlements`); the plan comes as "Free" or "Paid". */
type EntitlementsApiDto = Omit<Entitlements, "plan"> & { plan: "Free" | "Paid" };

/** The signed-in user's plan, what it allows and how much of it they have used. The backend enforces every limit. */
export async function getEntitlements(): Promise<Entitlements> {
  const dto: EntitlementsApiDto = await (await backendApi("/api/users/me/entitlements")).json();
  return { ...dto, plan: dto.plan === "Paid" ? "paid" : "free" };
}
