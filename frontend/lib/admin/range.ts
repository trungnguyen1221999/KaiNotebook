/** Days as `YYYY-MM-DD` (UTC), the way the backend takes them. No time zone maths: a day is just its label. */

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDay = (value: string | undefined): value is string => !!value && ISO_DAY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** A calendar `Date` (local midnight) for a day label, so the picker shows the same day whatever the browser's time zone. */
export const toLocalDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const fromLocalDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export type RangePreset = { id: string; label: string; range: (today: string) => { from: string; to: string } };

const startOfMonth = (day: string) => `${day.slice(0, 7)}-01`;

export const RANGE_PRESETS: RangePreset[] = [
  { id: "today", label: "Today", range: (t) => ({ from: t, to: t }) },
  { id: "yesterday", label: "Yesterday", range: (t) => ({ from: addDays(t, -1), to: addDays(t, -1) }) },
  { id: "7d", label: "Last 7 days", range: (t) => ({ from: addDays(t, -6), to: t }) },
  { id: "30d", label: "Last 30 days", range: (t) => ({ from: addDays(t, -29), to: t }) },
  { id: "90d", label: "Last 90 days", range: (t) => ({ from: addDays(t, -89), to: t }) },
  { id: "week", label: "Week to date", range: (t) => ({ from: addDays(t, -((new Date(`${t}T00:00:00Z`).getUTCDay() + 6) % 7)), to: t }) },
  { id: "month", label: "Month to date", range: (t) => ({ from: startOfMonth(t), to: t }) },
  {
    id: "last-month",
    label: "Last month",
    range: (t) => {
      const last = addDays(startOfMonth(t), -1);
      return { from: startOfMonth(last), to: last };
    },
  },
  { id: "year", label: "Year to date", range: (t) => ({ from: `${t.slice(0, 4)}-01-01`, to: t }) },
];

export const COMPARE_MODES = [
  { id: "previous", label: "Previous period" },
  { id: "year", label: "Same period last year" },
] as const;

export type CompareMode = (typeof COMPARE_MODES)[number]["id"] | "none";

/** What the address asks to compare with; anything unknown means the default, the previous period. */
export const parseCompare = (value: string | undefined): CompareMode => (value === "none" || value === "year" ? value : "previous");
