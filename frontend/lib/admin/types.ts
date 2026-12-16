/** What the backend's `/api/admin/*` endpoints return (see `AdminModels.cs`). Counts and account facts only, never notebook content. */

import type { CustomTemplate } from "@/lib/notebooks/templates";

/** What happened in one stretch of days. */
export type RangeStats = { signups: number; notebooksCreated: number; aiUses: number; taskRuns: number; runs: number; failedRuns: number };

/** One day's activity, for the charts. `day` is `YYYY-MM-DD` (UTC). */
export type DayStats = { day: string; signups: number; aiUses: number; taskRuns: number; runs: number };

export type SystemStatus = { ai: boolean; webSearch: boolean; videoSearch: boolean; voice: boolean; payments: boolean; paymentsTestMode: boolean };

/**
 * `current` covers `from` to `to` (both days included). `previous` is what it is compared with, over `compareFrom` to `compareTo` (the same number of
 * days), one entry per day in `previousDays`; all four are null when comparing is off. The rest is how things stand now.
 */
export type AdminOverview = {
  from: string;
  to: string;
  current: RangeStats;
  compareFrom: string | null;
  compareTo: string | null;
  previous: RangeStats | null;
  previousDays: DayStats[] | null;
  days: DayStats[];
  users: number;
  googleUsers: number;
  guests: number;
  admins: number;
  notebooks: number;
  scheduledTasks: number;
  enabledScheduledTasks: number;
  stuckRuns: number;
  activeSubscribers: number;
  pastDueSubscribers: number;
  monthlyRecurringRevenue: number;
  currency: string;
  system: SystemStatus;
};

export type AccountType = "Google" | "Guest";
export type Role = "Member" | "Admin" | "DemoAdmin";
export type SubscriptionStatus = "None" | "Active" | "PastDue" | "Canceled";

export type AdminUserRow = {
  id: string;
  email: string | null;
  name: string | null;
  accountType: AccountType;
  role: Role;
  plan: "Free" | "Pro";
  subscriptionStatus: SubscriptionStatus | null;
  createdAt: string;
  notebooks: number;
  tasks: number;
};

export type Paged<T> = { items: T[]; page: number; pageSize: number; total: number };

export type AdminPrice = {
  amount: number;
  currency: string;
  interval: "Day" | "Week" | "Month" | "Year";
  intervalCount: number;
  quantity: number;
  /** The price spread over a month. */
  monthlyAmount: number;
};

export type AdminSubscription = {
  userId: string;
  email: string | null;
  status: SubscriptionStatus;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  updatedAt: string;
  /** What Stripe charges for it; null while not known yet. */
  price: AdminPrice | null;
};

export type AdminRun = {
  id: string;
  taskName: string;
  status: "Queued" | "Running" | "Succeeded" | "Failed";
  trigger: "Schedule" | "Manual";
  createdAt: string;
  finishedAt: string | null;
  error: string | null;
};

export type AdminUser = {
  id: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  accountType: AccountType;
  role: Role;
  plan: "Free" | "Pro";
  complimentary: boolean;
  /** When a Pro plan an admin gave ends; null if none is running. */
  complimentaryProUntil: string | null;
  /** The address is on the `Admin:Emails` list, so the role can only be taken away there. */
  adminFromList: boolean;
  /** An admin made this user an admin. */
  adminByHand: boolean;
  createdAt: string;
  notebooks: number;
  tasks: number;
  enabledTasks: number;
  /** `limit: null` is unlimited. */
  ai: { used: number; limit: number | null; resetsAt: string | null };
  taskRuns: { used: number; limit: number | null; resetsAt: string | null };
  subscription: AdminSubscription | null;
  recentRuns: AdminRun[];
};

/** What a sync from Stripe did. */
export type PaymentSync = {
  checked: number;
  subscriptionsUpdated: number;
  paymentsAdded: number;
  refundsRecorded: number;
  failed: number;
  /** There were more subscriptions than one run looks at; run it again for the rest. */
  more: boolean;
};

/** One line of the payment ledger: an invoice, whether it was collected, and how much of it has been given back. */
export type AdminPayment = {
  invoiceId: string;
  email: string | null;
  status: "Failed" | "Paid";
  amount: number;
  refunded: number;
  currency: string;
  at: string;
};

/** What was collected over a range. `net` is below zero when more was given back than was collected in it. */
export type RevenueTotals = { gross: number; refunded: number; net: number; payments: number; failedPayments: number };

export type RevenueDay = { day: string; gross: number; refunded: number; net: number };

export type AdminRevenue = {
  from: string;
  to: string;
  compareFrom: string | null;
  compareTo: string | null;
  /** Everything here is in this currency. */
  currency: string;
  current: RevenueTotals;
  previous: RevenueTotals | null;
  days: RevenueDay[];
  previousDays: RevenueDay[] | null;
  monthlyRecurringRevenue: number;
  mrrAfterEndings: number;
  /** Paid-up subscriptions with no known price (or one in another currency), so not in the monthly figures. */
  subscriptionsNotCounted: number;
  /** Ledger lines in the range in another currency, so not in the totals. */
  paymentsInOtherCurrency: number;
  active: number;
  pastDue: number;
  endingAtPeriodEnd: number;
  canceledLast30Days: number;
  paymentsEnabled: boolean;
  paymentsTestMode: boolean;
  subscriptions: AdminSubscription[];
  recentPayments: AdminPayment[];
};

export type AdminSettings = {
  plans: {
    free: { notebooks: number | null; aiUsesPerMonth: number | null; taskRunsPerMonth: number | null };
    paid: { notebooks: number | null; aiUsesPerMonth: number | null; taskRunsPerMonth: number | null };
    paidPrice: number;
    currency: string;
    paymentsEnabled: boolean;
  };
  pastDueGraceDays: number;
  taskMinIntervalMinutes: number;
  taskRunBudgetMinutes: number;
  schedulerTickSeconds: number;
  maxParallelRuns: number;
  maxTasksPerUser: number;
};

/** What the Users list is filtered and ordered by; each field is a query-string value. */
export type UserListQuery = {
  search?: string;
  accountType?: string;
  role?: string;
  plan?: string;
  sort?: string;
  page?: number;
};

/** Visitors seen at one place in the last 10 minutes. `latitude` and `longitude` are null when only the country is known. */
export type LiveLocation = { countryCode: string; country: string; city: string | null; latitude: number | null; longitude: number | null; visitors: number };

/** The first three are visitors, by the page they are on; `usingAi` is signed-in users who used the AI. */
export type LiveBehavior = { browsing: number; inNotebook: number; onPricing: number; usingAi: number };

/** The Live View (`GET /api/admin/live`). `pageViewsPerMinute` has one bar for each of the last 30 minutes, the current one last. */
export type LiveView = {
  at: string;
  visitorsNow: number;
  sessionsToday: number;
  pageViewsToday: number;
  signupsToday: number;
  pageViewsPerMinute: { minute: string; views: number }[];
  behavior: LiveBehavior;
  locations: LiveLocation[];
  geoConfigured: boolean;
};

export type TrafficStats = { sessions: number; pageViews: number };

/** One day's traffic, for the charts. `day` is `YYYY-MM-DD` (UTC). */
export type DayTraffic = { day: string; sessions: number; pageViews: number };

/** A page or referring site and how many views or visits it had. */
export type CountItem = { name: string; count: number };

/** A country (`city` null) or a city and how many visits came from it. */
export type Place = { countryCode: string; country: string; city: string | null; sessions: number };

/** Visits in the range, then what became of the accounts created in it (admins left out). */
export type Funnel = { visits: number; signups: number; createdNotebook: number; usedAi: number; subscribed: number };

/**
 * `GET /api/admin/traffic`. `current` covers `from` to `to`; `previous` is what it is compared with over `compareFrom` to `compareTo`,
 * one entry per day in `previousDays`. All four are null when comparing is off.
 */
export type Traffic = {
  from: string;
  to: string;
  current: TrafficStats;
  compareFrom: string | null;
  compareTo: string | null;
  previous: TrafficStats | null;
  previousDays: DayTraffic[] | null;
  days: DayTraffic[];
  topPages: CountItem[];
  topReferrers: CountItem[];
  topCountries: Place[];
  topCities: Place[];
  funnel: Funnel;
  geoConfigured: boolean;
};

export type SettingSource = "Unset" | "Configuration" | "Database";

/**
 * One setting of an outside service. A secret's `value` is only its last four characters behind dots (never the whole key); a plain
 * setting's `value` is shown as it is. `source` says where the current value comes from.
 */
export type IntegrationField = { key: string; label: string; secret: boolean; required: boolean; source: SettingSource; value: string | null; prefix: string | null };

export type Integration = { id: string; name: string; description: string; configured: boolean; fields: IntegrationField[] };

/** Who changed which setting and when; never the value. */
export type AuditEntry = { at: string; actor: string | null; action: string; target: string; detail: string | null };

/** `GET /api/admin/integrations`. `canStoreSecrets` is false while the backend has no master key. */
export type Integrations = { canStoreSecrets: boolean; services: Integration[]; recentChanges: AuditEntry[] };

export type IntegrationTest = { ok: boolean; message: string };

/** What an admin sends to make or change a template. */
export type TemplateInput = Pick<CustomTemplate, "name" | "description" | "category" | "emoji" | "spec">;

/** A template as an admin sees it, with where it is used. */
export type AdminTemplate = { template: CustomTemplate; usage: { notebooks: number; pages: number }; updatedAt: string };

export type LiveEventKind = "Visit" | "Signup" | "Subscription";

/** One line of the Live View's activity feed. It says what happened and where, never who. */
export type LiveEvent = { at: string; kind: LiveEventKind; message: string };
