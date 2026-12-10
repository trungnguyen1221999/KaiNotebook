/**
 * Friendly schedules ⇄ five-field cron expressions (minute hour day month weekday),
 * plus a timezone-aware "next runs" preview. Shared by the schedule form
 * (client) and the scheduler (server).
 */

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type Frequency =
  | { kind: "daily"; time: string }
  | { kind: "weekdays"; time: string }
  | { kind: "weekly"; days: number[]; time: string }
  | { kind: "monthly"; day: number; time: string }
  | { kind: "hourly"; every: number; minute: number }
  | { kind: "custom"; cron: string };

export const FREQUENCY_KINDS: { id: Frequency["kind"]; label: string }[] = [
  { id: "daily", label: "Every day" },
  { id: "weekdays", label: "Weekdays" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
  { id: "hourly", label: "Every few hours" },
  { id: "custom", label: "Custom (cron)" },
];

/** CloudHike Jobs' shortest gap between a schedule's runs on the Free plan. */
export const MIN_INTERVAL_MINUTES = 15;

const pad = (n: number) => String(n).padStart(2, "0");

export function parseTime(time: string): { h: number; m: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  const h = match ? Math.min(23, Number(match[1])) : 8;
  const m = match ? Math.min(59, Number(match[2])) : 0;
  return { h, m };
}

export const formatTime = (h: number, m: number) => `${pad(h)}:${pad(m)}`;

/** "08:00" → "8:00 AM". */
export function time12(time: string) {
  const { h, m } = parseTime(time);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}

export function frequencyToCron(f: Frequency): string {
  switch (f.kind) {
    case "custom":
      return f.cron.trim().replace(/\s+/g, " ");
    case "hourly": {
      const every = Math.min(12, Math.max(1, Math.round(f.every)));
      const minute = Math.min(59, Math.max(0, Math.round(f.minute)));
      return `${minute} ${every === 1 ? "*" : `*/${every}`} * * *`;
    }
  }
  const { h, m } = parseTime(f.time);
  switch (f.kind) {
    case "daily":
      return `${m} ${h} * * *`;
    case "weekdays":
      return `${m} ${h} * * 1-5`;
    case "weekly": {
      const days = [...new Set(f.days.filter((d) => d >= 0 && d <= 6))].sort();
      return `${m} ${h} * * ${days.length ? days.join(",") : "1"}`;
    }
    case "monthly":
      return `${m} ${h} ${Math.min(28, Math.max(1, Math.round(f.day)))} * *`;
  }
}

/** The friendly form of a cron expression when it has one, else `custom`. */
export function cronToFrequency(cron: string): Frequency {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return { kind: "custom", cron };
  const [mi, ho, dom, mon, dow] = parts;
  const isNum = (s: string) => /^\d{1,2}$/.test(s);
  if (isNum(mi) && mon === "*") {
    if (isNum(ho)) {
      const time = formatTime(Number(ho), Number(mi));
      if (dom === "*" && dow === "*") return { kind: "daily", time };
      if (dom === "*" && dow === "1-5") return { kind: "weekdays", time };
      if (dom === "*" && /^[0-6](,[0-6])*$/.test(dow)) return { kind: "weekly", days: dow.split(",").map(Number), time };
      if (isNum(dom) && dow === "*") return { kind: "monthly", day: Number(dom), time };
    }
    if (dom === "*" && dow === "*" && (ho === "*" || /^\*\/\d{1,2}$/.test(ho))) {
      return { kind: "hourly", every: ho === "*" ? 1 : Number(ho.slice(2)), minute: Number(mi) };
    }
  }
  return { kind: "custom", cron };
}

/** "Every day at 8:00 AM", "Mon, Wed and Fri at 9:30 AM", … */
export function describeFrequency(f: Frequency): string {
  switch (f.kind) {
    case "daily":
      return `Every day at ${time12(f.time)}`;
    case "weekdays":
      return `Weekdays at ${time12(f.time)}`;
    case "weekly": {
      const days = [...new Set(f.days)].sort();
      const names = days.length === 1 ? [WEEKDAY_LONG[days[0]]] : days.map((d) => WEEKDAY_NAMES[d]);
      const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "Monday";
      return `Every ${list} at ${time12(f.time)}`;
    }
    case "monthly":
      return `Monthly on day ${f.day} at ${time12(f.time)}`;
    case "hourly":
      return f.every === 1 ? `Every hour at :${pad(f.minute)}` : `Every ${f.every} hours at :${pad(f.minute)}`;
    case "custom":
      return `Cron “${f.cron}”`;
  }
}

export const describeCron = (cron: string) => describeFrequency(cronToFrequency(cron));

/* -------------------------------------------------------------------------- */
/* Matching                                                                   */
/* -------------------------------------------------------------------------- */

type Field = { min: number; max: number };
const FIELDS: Field[] = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12 },
  { min: 0, max: 7 },
];

/** The values one cron field allows, or null if it is malformed. */
function expand(expr: string, { min, max }: Field): Set<number> | null {
  const out = new Set<number>();
  for (const part of expr.split(",")) {
    const m = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    const step = m[2] ? Number(m[2]) : 1;
    if (step < 1) return null;
    let lo = min;
    let hi = max;
    if (m[1] !== "*") {
      const [a, b] = m[1].split("-").map(Number);
      lo = a;
      hi = b ?? (m[2] ? max : a);
    }
    if (lo < min || hi > max || lo > hi) return null;
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out;
}

type Parsed = { sets: Set<number>[]; domStar: boolean; dowStar: boolean };

function parseCron(cron: string): Parsed | null {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const sets: Set<number>[] = [];
  for (let i = 0; i < 5; i++) {
    const s = expand(parts[i], FIELDS[i]);
    if (!s) return null;
    sets.push(s);
  }
  if (sets[4].has(7)) sets[4].add(0);
  return { sets, domStar: parts[2] === "*", dowStar: parts[4] === "*" };
}

/** Wall-clock parts of `date` in `timeZone`. */
function zoned(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
    weekday: WEEKDAY_NAMES.indexOf(get("weekday") as (typeof WEEKDAY_NAMES)[number]),
  };
}

export function isValidTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * The next `count` times the cron fires in `timeZone`, after `from`.
 * Steps by minute but skips whole hours and days that cannot match.
 */
export function nextRuns(cron: string, timeZone: string, count = 3, from = new Date()): Date[] {
  const p = parseCron(cron);
  if (!p || !isValidTimezone(timeZone)) return [];
  const [mins, hours, doms, months, dows] = p.sets;
  const out: Date[] = [];
  let t = Math.floor(from.getTime() / 60_000) * 60_000 + 60_000;
  const end = t + 400 * 24 * 60 * 60_000;
  while (out.length < count && t < end) {
    const z = zoned(new Date(t), timeZone);
    const dayOk =
      months.has(z.month) &&
      (p.domStar && p.dowStar
        ? true
        : p.domStar
          ? dows.has(z.weekday)
          : p.dowStar
            ? doms.has(z.day)
            : doms.has(z.day) || dows.has(z.weekday));
    if (!dayOk) {
      t += ((23 - z.hour) * 60 + (60 - z.minute)) * 60_000;
      continue;
    }
    if (!hours.has(z.hour)) {
      t += (60 - z.minute) * 60_000;
      continue;
    }
    if (mins.has(z.minute)) out.push(new Date(t));
    t += 60_000;
  }
  return out;
}

/** Why a cron expression can't be used, or null when it is fine. */
export function cronProblem(cron: string): string | null {
  if (!parseCron(cron)) return "Use five fields: minute hour day-of-month month day-of-week, e.g. “0 8 * * *”.";
  const runs = nextRuns(cron, "UTC", 6);
  if (!runs.length) return "That schedule never runs.";
  for (let i = 1; i < runs.length; i++) {
    if (runs[i].getTime() - runs[i - 1].getTime() < MIN_INTERVAL_MINUTES * 60_000) {
      return `Runs must be at least ${MIN_INTERVAL_MINUTES} minutes apart.`;
    }
  }
  return null;
}

/** "Tue, Dec 1, 8:00 AM" in the schedule's timezone. */
export function formatInZone(date: Date, timeZone: string, opts: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: isValidTimezone(timeZone) ? timeZone : "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...opts,
  }).format(date);
}
