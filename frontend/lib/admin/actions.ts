"use server";

import { revalidatePath } from "next/cache";

import type { Integration, IntegrationTest } from "@/lib/admin/types";
import { requireUser } from "@/lib/auth/session";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

type Failure = { ok: false; error: string };

/**
 * Changes one service's settings. `values` maps a configuration key to its new value: a value sets it, an empty string removes the admin's
 * value (so the configuration applies again), and a key left out is not touched. The backend checks the caller is an admin and the values.
 */
export async function saveIntegration(serviceId: string, values: Record<string, string>): Promise<{ ok: true; integration: Integration } | Failure> {
  await requireUser("/admin/integrations");

  try {
    const res = await backendApi(`/api/admin/integrations/${encodeURIComponent(serviceId)}`, { method: "PUT", body: JSON.stringify({ values }) });
    const integration = (await res.json()) as Integration;
    revalidatePath("/admin/integrations");
    return { ok: true, integration };
  } catch (err) {
    console.error("saveIntegration failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Couldn't save. Please try again." };
  }
}

/** Asks the service's provider whether it accepts the current settings. */
export async function testIntegration(serviceId: string): Promise<{ ok: true; result: IntegrationTest } | Failure> {
  await requireUser("/admin/integrations");

  try {
    const res = await backendApi(`/api/admin/integrations/${encodeURIComponent(serviceId)}/test`, { method: "POST" });
    return { ok: true, result: (await res.json()) as IntegrationTest };
  } catch (err) {
    console.error("testIntegration failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Couldn't run the test. Please try again." };
  }
}
