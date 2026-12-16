import "server-only";

import { redirect } from "next/navigation";

import type { AdminOverview, AdminRevenue, AdminSettings, AdminTemplate, AdminUser, AdminUserRow, AuditEntry, Integrations, LiveView, Paged, Traffic, UserListQuery } from "@/lib/admin/types";
import { getCurrentUser } from "@/lib/auth/session";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";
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

/**
 * The backend call behind every admin read. A page renders at the same time as the admin layout, so a visitor who isn't signed in as an admin
 * would otherwise make the page throw (and log an error) just before the layout redirects them; send them there from here instead.
 */
async function adminApi(path: string): Promise<Response> {
  try {
    return await backendApi(path);
  } catch (err) {
    if (err instanceof BackendApiError && err.status === 401) redirect(`/admin/sign-in?next=${encodeURIComponent("/admin")}`);
    if (err instanceof BackendApiError && err.status === 403) redirect("/dashboard");
    throw err;
  }
}

/** Like `adminApi`, but a 404 or 403 on one thing resolves to `null` (it isn't there, or no access). */
async function adminApiOrNull(path: string): Promise<Response | null> {
  try {
    return await adminApi(path);
  } catch (err) {
    if (err instanceof BackendApiError && err.status === 404) return null;
    throw err;
  }
}
/** The days to look at, as `YYYY-MM-DD` (leave both out for the last 30 days), and what to compare them with. */
export async function getAdminOverview(range: { from?: string; to?: string; compare?: string } = {}): Promise<AdminOverview> {
  const params = new URLSearchParams();
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  if (range.compare) params.set("compare", range.compare);
  const query = params.toString();
  return (await adminApi(`/api/admin/overview${query ? `?${query}` : ""}`)).json();
}

/** Visits, page views, top pages, referrers and places over a range of days, and the sign-up funnel. */
export async function getAdminTraffic(range: { from?: string; to?: string; compare?: string } = {}): Promise<Traffic> {
  const params = new URLSearchParams();
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  if (range.compare) params.set("compare", range.compare);
  const query = params.toString();
  return (await adminApi(`/api/admin/traffic${query ? `?${query}` : ""}`)).json();
}

/** Every outside service with its settings (secrets masked) and the latest changes to them. */
export async function getIntegrations(): Promise<Integrations> {
  return (await adminApi("/api/admin/integrations")).json();
}

/** Who is on the site right now, for the Live View. */
export async function getLiveView(): Promise<LiveView> {
  return (await adminApi("/api/admin/live")).json();
}

/** The latest admin actions, newest first. */
export async function getAdminAudit(): Promise<AuditEntry[]> {
  return (await adminApi("/api/admin/audit?take=200")).json();
}

export async function listAdminUsers(query: UserListQuery): Promise<Paged<AdminUserRow>> {
  const params = new URLSearchParams({ pageSize: String(USERS_PAGE_SIZE), page: String(query.page ?? 1) });
  for (const key of ["search", "accountType", "role", "plan", "sort"] as const) {
    const value = query[key];
    if (value) params.set(key, value);
  }
  return (await adminApi(`/api/admin/users?${params}`)).json();
}

/** One user for support, or null when there is no such user. */
export async function getAdminUser(id: string): Promise<AdminUser | null> {
  const res = await adminApiOrNull(`/api/admin/users/${encodeURIComponent(id)}`);
  return res ? res.json() : null;
}

/** What was really collected (from the payment ledger) over a range of days, and what the running subscriptions bring in per month. */
export async function getAdminRevenue(range: { from?: string; to?: string; compare?: string } = {}): Promise<AdminRevenue> {
  const params = new URLSearchParams();
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  if (range.compare) params.set("compare", range.compare);
  const query = params.toString();
  return (await adminApi(`/api/admin/revenue${query ? `?${query}` : ""}`)).json();
}

export async function getAdminSettings(): Promise<AdminSettings> {
  return (await adminApi("/api/admin/settings")).json();
}

/** Every template, drafts and retired ones too, with where each is used. */
export async function listAdminTemplates(): Promise<AdminTemplate[]> {
  return (await adminApi("/api/admin/templates")).json();
}

/** One template for the editor, or null when there is no such template. */
export async function getAdminTemplate(id: string): Promise<AdminTemplate | null> {
  const res = await adminApiOrNull(`/api/admin/templates/${encodeURIComponent(id)}`);
  return res ? res.json() : null;
}
