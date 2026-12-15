import { formatPrice } from "@/lib/billing/plans";

// UTC, so what an admin reads doesn't depend on the server's or the browser's time zone.
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export const formatDate = (iso: string | null | undefined) => (iso ? date.format(new Date(iso)) : "—");
export const formatDateTime = (iso: string | null | undefined) => (iso ? `${dateTime.format(new Date(iso))} UTC` : "—");
/** "14 Dec" for a `YYYY-MM-DD` day. */
export const formatDay = (day: string) => shortDay.format(new Date(`${day}T00:00:00Z`));
export const formatMoney = (amount: number, currency: string) => formatPrice(amount, currency);
export const formatCount = (n: number) => new Intl.NumberFormat("en-GB").format(n);
/** "3 of 20", or "3 of unlimited" when there is no limit. */
export const formatUsage = (used: number, limit: number | null) => `${formatCount(used)} of ${limit === null ? "unlimited" : formatCount(limit)}`;
