import "server-only";

import { redirect } from "next/navigation";

import type { AdminOverview, AdminRevenue, AdminSettings, AdminTemplate, AdminUser, AdminUserRow, AuditEntry, Integrations, LiveView, Paged, Traffic, UserListQuery } from "@/lib/admin/types";
import { getCurrentUser } from "@/lib/auth/session";
import { BackendApiError, backendApi, backendApiOrNull } from "@/lib/notebooks/api";
import { getMe, type Me } from "@/lib/settings/service";

export const USERS_PAGE_SIZE = 25;

/**
 * Lets only an admin through. The answer comes from the backend (`isAdmin` read from the database), not from the session
 * token, so someone taken off the admin list is out at once. The backend enforces it again on every `/api/admin` call; this
 * only decides what the browser is shown.
 */
export async function requireAdmin(next = "/admin"): Promise<Me> {
  const signIn = `/admin/sign-in?next=${encodeURIComponent(next)}`;
  if (!(await getCurrentUser())) redirect(signIn);

  let me: Me;
  try {
    me = await getMe();
  } catch (err) {
    if (err instanceof BackendApiError && (err.status === 401 || err.status === 404)) redirect(signIn);
    throw err;
  }
  if (!me.isAdmin) redirect("/dashboard");
  return me;
}

/** The days to look at, as `YYYY-MM-DD` (leave both out for the last 30 days), and what to compare them with. */
export async function getAdminOverview(range: { from?: string; to?: string; compare?: string } = {}): Promise<AdminOverview> {
  const params = new URLSearchParams();
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  if (range.compare) params.set("compare", range.compare);
  const query = params.toString();
  return (await backendApi(`/api/admin/overview${query ? `?${query}` : ""}`)).json();
}

/** Visits, page views, top pages, referrers and places over a range of days, and the sign-up funnel. */
export async function getAdminTraffic(range: { from?: string; to?: string; compare?: string } = {}): Promise<Traffic> {
  const params = new URLSearchParams();
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  if (range.compare) params.set("compare", range.compare);
  const query = params.toString();
  return (await backendApi(`/api/admin/traffic${query ? `?${query}` : ""}`)).json();
}

/** Every outside service with its settings (secrets masked) and the latest changes to them. */
export async function getIntegrations(): Promise<Integrations> {
  return (await backendApi("/api/admin/integrations")).json();
}

/** Who is on the site right now, for the Live View. */
export async function getLiveView(): Promise<LiveView> {
  return (await backendApi("/api/admin/live")).json();
}

/** The latest admin actions, newest first. */
export async function getAdminAudit(): Promise<AuditEntry[]> {
  return (await backendApi("/api/admin/audit?take=200")).json();
}

export async function listAdminUsers(query: UserListQuery): Promise<Paged<AdminUserRow>> {
  const params = new URLSearchParams({ pageSize: String(USERS_PAGE_SIZE), page: String(query.page ?? 1) });
  for (const key of ["search", "accountType", "role", "plan", "sort"] as const) {
    const value = query[key];
    if (value) params.set(key, value);
  }
  return (await backendApi(`/api/admin/users?${params}`)).json();
}

/** One user for support, or null when there is no such user. */
export async function getAdminUser(id: string): Promise<AdminUser | null> {
  const res = await backendApiOrNull(`/api/admin/users/${encodeURIComponent(id)}`);
  return res ? res.json() : null;
}

/** What was really collected (from the payment ledger) over a range of days, and what the running subscriptions bring in per month. */
export async function getAdminRevenue(range: { from?: string; to?: string; compare?: string } = {}): Promise<AdminRevenue> {
  const params = new URLSearchParams();
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  if (range.compare) params.set("compare", range.compare);
  const query = params.toString();
  return (await backendApi(`/api/admin/revenue${query ? `?${query}` : ""}`)).json();
}

export async function getAdminSettings(): Promise<AdminSettings> {
  return (await backendApi("/api/admin/settings")).json();
}

/** Every template, drafts and retired ones too, with where each is used. */
export async function listAdminTemplates(): Promise<AdminTemplate[]> {
  return (await backendApi("/api/admin/templates")).json();
}

/** One template for the editor, or null when there is no such template. */
export async function getAdminTemplate(id: string): Promise<AdminTemplate | null> {
  const res = await backendApiOrNull(`/api/admin/templates/${encodeURIComponent(id)}`);
  return res ? res.json() : null;
}
