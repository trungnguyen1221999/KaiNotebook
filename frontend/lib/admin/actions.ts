"use server";

import { revalidatePath } from "next/cache";

import type { AdminTemplate, Integration, IntegrationTest, PaymentSync, TemplateInput } from "@/lib/admin/types";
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

/** What a user's page lets an admin do. Each runs on the backend, which checks the caller is an admin and applies the rules; the result is a message if it was refused. */
type Done = { ok: true } | Failure;

async function userAction(userId: string, path: string, init: RequestInit, failure: string): Promise<Done> {
  await requireUser(`/admin/users/${userId}`);

  try {
    await backendApi(`/api/admin/users/${encodeURIComponent(userId)}${path}`, init);
    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/admin/users");
    revalidatePath("/admin/audit");
    return { ok: true };
  } catch (err) {
    console.error("admin user action failed", path, err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : failure };
  }
}

/** Gives the user the Pro plan for a number of days, without paying. */
export async function grantPro(userId: string, days: number): Promise<Done> {
  return userAction(userId, "/pro", { method: "POST", body: JSON.stringify({ days }) }, "Couldn't give Pro. Please try again.");
}

/** Takes back a Pro plan an admin gave. */
export async function revokePro(userId: string): Promise<Done> {
  return userAction(userId, "/pro", { method: "DELETE" }, "Couldn't take Pro back. Please try again.");
}

/** Makes the user an admin, or a member again. */
export async function changeRole(userId: string, role: "Admin" | "Member"): Promise<Done> {
  return userAction(userId, "/role", { method: "PUT", body: JSON.stringify({ role }) }, "Couldn't change the role. Please try again.");
}

/** Permanently deletes the user's account and everything they own. */
export async function deleteUser(userId: string): Promise<Done> {
  const result = await userAction(userId, "", { method: "DELETE" }, "Couldn't delete the account. Please try again.");
  // The page the admin was on no longer exists.
  if (result.ok) revalidatePath("/admin");
  return result;
}

/** Catches the app up with Stripe: fills in subscriptions' prices and the payment ledger where they are missing. */
export async function syncPayments(): Promise<{ ok: true; result: PaymentSync } | Failure> {
  await requireUser("/admin/revenue");

  try {
    const res = await backendApi("/api/admin/revenue/sync", { method: "POST" });
    const result = (await res.json()) as PaymentSync;
    revalidatePath("/admin/revenue");
    revalidatePath("/admin");
    return { ok: true, result };
  } catch (err) {
    console.error("syncPayments failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Couldn't sync with Stripe. Please try again." };
  }
}

/** Template actions: each runs on the backend, which checks the caller is an admin and validates the template (so a message comes back if it is refused). */
async function templateCall<T>(path: string, init: RequestInit, failure: string): Promise<{ ok: true; value: T } | Failure> {
  await requireUser("/admin/templates");

  try {
    const res = await backendApi(`/api/admin/templates${path}`, init);
    const value = res.status === 204 ? (undefined as T) : ((await res.json()) as T);
    revalidatePath("/admin/templates");
    revalidatePath("/admin/audit");
    return { ok: true, value };
  } catch (err) {
    console.error("admin template action failed", path, err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : failure };
  }
}

/** Makes a template. It starts as a draft that nobody can choose until it is published. */
export async function createTemplate(input: TemplateInput): Promise<{ ok: true; template: AdminTemplate } | Failure> {
  const result = await templateCall<AdminTemplate>("", { method: "POST", body: JSON.stringify(input) }, "Couldn't save the template. Please try again.");
  return result.ok ? { ok: true, template: result.value } : result;
}

/** Changes a template; every page that uses it looks different at once. */
export async function updateTemplate(id: string, input: TemplateInput): Promise<{ ok: true; template: AdminTemplate } | Failure> {
  const result = await templateCall<AdminTemplate>(`/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }, "Couldn't save the template. Please try again.");
  if (result.ok) revalidatePath(`/admin/templates/${id}`);
  return result.ok ? { ok: true, template: result.value } : result;
}

/** Offers the template to everyone, or stops offering it (pages that already use it keep working). */
export async function setTemplatePublished(id: string, published: boolean): Promise<{ ok: true; template: AdminTemplate } | Failure> {
  const result = await templateCall<AdminTemplate>(
    `/${encodeURIComponent(id)}/publish`,
    { method: "POST", body: JSON.stringify({ published }) },
    "Couldn't change whether it is offered. Please try again.",
  );
  if (result.ok) revalidatePath(`/admin/templates/${id}`);
  return result.ok ? { ok: true, template: result.value } : result;
}

/** Deletes a template nobody uses; the backend refuses one in use. */
export async function deleteTemplate(id: string): Promise<Done> {
  const result = await templateCall<void>(`/${encodeURIComponent(id)}`, { method: "DELETE" }, "Couldn't delete the template. Please try again.");
  return result.ok ? { ok: true } : result;
}
