/** What the backend's `/api/admin/*` endpoints return (see `AdminModels.cs`). Counts and account facts only, never notebook content. */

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
export type Role = "Member" | "Admin";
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

export type AdminSubscription = {
  userId: string;
  email: string | null;
  status: SubscriptionStatus;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  updatedAt: string;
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

export type AdminRevenue = {
  price: number;
  currency: string;
  active: number;
  pastDue: number;
  endingAtPeriodEnd: number;
  canceledLast30Days: number;
  monthlyRecurringRevenue: number;
  mrrAfterEndings: number;
  paymentsEnabled: boolean;
  paymentsTestMode: boolean;
  subscriptions: AdminSubscription[];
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

export type LiveEventKind = "Visit" | "Signup" | "Subscription";

/** One line of the Live View's activity feed. It says what happened and where, never who. */
export type LiveEvent = { at: string; kind: LiveEventKind; message: string };
