import { boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

/** Per-user settings saved from Settings (see lib/settings/preferences.ts). */
export type UserPreferences = {
  notifications?: Partial<Record<"shareInvites" | "taskFailures" | "productUpdates", boolean>>;
};

/**
 * Application users. Credentials and sessions live in CloudHike Auth;
 * this table mirrors the profile so app data (notebooks, notes) can
 * reference a local user row.
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** The user's id in CloudHike Auth. */
  authUserId: text("auth_user_id").notNull().unique(),
  name: text("name"),
  email: text("email").notNull().unique(),
  image: text("image"),
  /** How the account was first created: "email" or "google". */
  provider: text("provider").notNull().default("email"),
  /**
   * The user's Browserbase Context: the cloud browser's saved cookies and
   * storage, reused by every agent browser session so sign-ins persist.
   */
  browserContextId: text("browser_context_id"),
  /** Settings the user chose (notifications…). Theme lives in the browser. */
  preferences: jsonb("preferences").$type<UserPreferences>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

/** A user's notebook. Pages and notes will reference this row. */
export const notebooks = pgTable(
  "notebooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    emoji: text("emoji").notNull().default("📓"),
    /** Preset cover key (see lib/notebooks/covers.ts). Used when no custom image is set. */
    cover: text("cover").notNull().default("indigo"),
    /** Object key of a user-uploaded cover in the storage bucket. Takes precedence over `cover`. */
    coverImageKey: text("cover_image_key"),
    /** Default page template for new pages (see lib/notebooks/templates.ts). */
    template: text("template").notNull().default("blank"),
    /**
     * What anyone signed in with the notebook's link may do: "restricted"
     * (only the owner and invited people), "view" or "edit".
     */
    linkAccess: text("link_access").notNull().default("restricted"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("notebooks_user_updated_idx").on(t.userId, t.updatedAt)],
);

export type NotebookRow = typeof notebooks.$inferSelect;
export type NewNotebookRow = typeof notebooks.$inferInsert;

/**
 * A person invited to a notebook by email. Keyed on email (not a user id) so
 * an invite works before the person has an account; they get access as soon
 * as they sign in with that address.
 */
export const notebookShares = pgTable(
  "notebook_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    notebookId: uuid("notebook_id")
      .notNull()
      .references(() => notebooks.id, { onDelete: "cascade" }),
    /** Lower-cased email address of the invited person. */
    email: text("email").notNull(),
    /** "view" (read only) or "edit". */
    role: text("role").notNull().default("view"),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [unique("notebook_shares_notebook_email_uq").on(t.notebookId, t.email), index("notebook_shares_email_idx").on(t.email)],
);

export type NotebookShareRow = typeof notebookShares.$inferSelect;

/** A page in a notebook, ordered by `position`. */
export const pages = pgTable(
  "pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    notebookId: uuid("notebook_id")
      .notNull()
      .references(() => notebooks.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    /** Page template key (see lib/notebooks/templates.ts). */
    template: text("template").notNull().default("blank"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("pages_notebook_position_idx").on(t.notebookId, t.position)],
);

export type PageRow = typeof pages.$inferSelect;

/**
 * Something placed on a page: text, a sticky note, a shape, an image, a table…
 * Geometry is in page pixels (816×1056); type-specific content lives in `data`
 * (see lib/notebooks/elements.ts).
 */
export const pageElements = pgTable(
  "page_elements",
  {
    id: uuid("id").primaryKey(),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    x: doublePrecision("x").notNull(),
    y: doublePrecision("y").notNull(),
    w: doublePrecision("w").notNull(),
    h: doublePrecision("h").notNull(),
    /** Stacking order within the page; higher draws on top. */
    z: integer("z").notNull().default(0),
    data: jsonb("data").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("page_elements_page_idx").on(t.pageId)],
);

export type PageElementRow = typeof pageElements.$inferSelect;

/**
 * A recurring AI agent task. CloudHike Jobs owns the timing (a cron schedule
 * that calls `/api/scheduled/execute`); this row owns what the agent does.
 */
export const scheduledTasks = pgTable(
  "scheduled_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** What the agent should do on each run, in the user's words. */
    instructions: text("instructions").notNull(),
    /** Five-field cron expression, read in `timezone`. */
    cron: text("cron").notNull(),
    timezone: text("timezone").notNull().default("UTC"),
    /**
     * Where results go: "page" adds a new page to `notebookId` each run;
     * "notebook" creates a fresh notebook (titled `notebookTitle` + date) each run.
     */
    output: text("output").notNull().default("page"),
    notebookId: uuid("notebook_id").references(() => notebooks.id, { onDelete: "set null" }),
    notebookTitle: text("notebook_title"),
    /** Page template for pages and notebooks the task creates. */
    template: text("template").notNull().default("blank"),
    /** Let the agent use the cloud browser for live information. */
    useBrowser: boolean("use_browser").notNull().default(true),
    model: text("model").notNull().default("smart"),
    enabled: boolean("enabled").notNull().default(true),
    /** The schedule's id in CloudHike Jobs. */
    jobsScheduleId: text("jobs_schedule_id"),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    lastStatus: text("last_status"),
    /** Why CloudHike skipped or could not create the schedule, if it did. */
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("scheduled_tasks_user_idx").on(t.userId, t.createdAt)],
);

export type ScheduledTaskRow = typeof scheduledTasks.$inferSelect;

/** One step of a run, as the history shows it. */
export type TaskRunStep = { label: string; url?: string; at: number };

/** One execution of a scheduled task. */
export const taskRuns = pgTable(
  "task_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => scheduledTasks.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The CloudHike Jobs run that started it; unique, so a redelivered run is handled once. */
    jobsRunId: text("jobs_run_id").unique(),
    /** "schedule" or "manual". */
    trigger: text("trigger").notNull().default("schedule"),
    /** queued → running → succeeded | failed. */
    status: text("status").notNull().default("queued"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    durationMs: integer("duration_ms"),
    /** The agent's closing summary (Markdown). */
    summary: text("summary"),
    error: text("error"),
    notebookId: uuid("notebook_id").references(() => notebooks.id, { onDelete: "set null" }),
    pageId: uuid("page_id"),
    /** Elements and pages the run added or changed. */
    changes: integer("changes").notNull().default(0),
    steps: jsonb("steps").$type<TaskRunStep[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("task_runs_task_idx").on(t.taskId, t.createdAt), index("task_runs_user_idx").on(t.userId, t.createdAt)],
);

export type TaskRunRow = typeof taskRuns.$inferSelect;

/**
 * A user's own backend on CloudHike.dev, linked with "Connect to CloudHike".
 * The access token (and any Browserbase key) is encrypted at rest; the
 * services' own keys are never stored here, only read from the user's
 * CloudHike project when needed.
 */
export const backendConnections = pgTable("backend_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Encrypted CloudHike Connect access token. */
  accessToken: text("access_token").notNull(),
  /** The CloudHike project created in the user's workspace for this app. */
  projectId: text("project_id"),
  projectName: text("project_name"),
  dashboardUrl: text("dashboard_url"),
  /** Encrypted Browserbase API key the user added (Browserbase isn't a CloudHike service). */
  browserbaseApiKey: text("browserbase_api_key"),
  browserbaseProjectId: text("browserbase_project_id"),
  /**
   * Encrypted JSON of the project's .env (DATABASE_URL, S3_*, JOBS_*, AI_*, EMAIL_*),
   * read from CloudHike when services become ready.
   */
  secrets: text("secrets"),
  /**
   * Where the user's notebooks live: "platform" (not moved yet), "moving",
   * "own" (on their CloudHike backend) or "failed" (a move that stopped; data is still on the platform).
   */
  dataStatus: text("data_status").notNull().default("platform"),
  dataError: text("data_error"),
  /** What the move is doing right now, shown in the dialog ("Copying 12 notebooks…"). */
  dataProgress: text("data_progress"),
  dataStatusAt: timestamp("data_status_at", { withTimezone: true }),
  connectedAt: timestamp("connected_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type BackendConnectionRow = typeof backendConnections.$inferSelect;

/**
 * Platform-side directory of notebooks stored on a user's own backend, so a
 * notebook link (or a shared notebook) can be found from its id alone. Holds
 * no content: only which owner's backend has the notebook.
 */
export const notebookDirectory = pgTable("notebook_directory", {
  notebookId: uuid("notebook_id").primaryKey(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("notebook_directory_owner_idx").on(t.ownerId)]);

/**
 * Who a notebook on a user's own backend is shared with, by email, so
 * "Shared with you" can find it. The share itself (with its role) lives on the owner's backend.
 */
export const shareDirectory = pgTable(
  "share_directory",
  {
    notebookId: uuid("notebook_id").notNull(),
    email: text("email").notNull(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("share_directory_notebook_email_uq").on(t.notebookId, t.email), index("share_directory_email_idx").on(t.email), index("share_directory_owner_idx").on(t.ownerId)],
);

/**
 * A user's paid plan, mirrored from Stripe by the webhook (lib/billing/service.ts).
 * No row, or a subscription that isn't active, means the Free plan. Always on
 * the platform database: billing never moves to a user's own backend.
 */
export const subscriptions = pgTable("subscriptions", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").unique(),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  /** "monthly" or "yearly" while a subscription exists; "free" otherwise. */
  plan: text("plan").notNull().default("free"),
  /** Stripe's subscription status: active, trialing, past_due, canceled, incomplete… */
  status: text("status"),
  priceId: text("price_id"),
  currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  /** The subscription ends at `currentPeriodEnd` instead of renewing. */
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type SubscriptionRow = typeof subscriptions.$inferSelect;

/**
 * AI requests a user made on the platform's AI, per period: "lifetime" on the
 * Free plan, "YYYY-MM" (UTC) on paid plans. Requests on a user's own CloudHike
 * AI aren't counted.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    period: text("period").notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.period] })],
);
