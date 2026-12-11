import "server-only";

import { and, count, eq, sql } from "drizzle-orm";
import type Stripe from "stripe";

import { aiUsage, backendConnections, db, notebooks, subscriptions, users, type Db, type SubscriptionRow, type User } from "@/db";
import { appOrigin, connectEnabled } from "@/lib/backend/config";
import { PLANS, isPaidPlan, type Entitlements, type LimitKind, type PaidPlanId, type PlanId } from "@/lib/billing/plans";
import { billingEnabled, planOfPrice, priceIdOf, stripe } from "@/lib/billing/stripe";
import { secretsOf, storeFor } from "@/lib/data/store";

/**
 * Plans, usage limits and Stripe subscriptions. Every limit is enforced here,
 * on the server; the UI only mirrors it.
 *
 * - Notebooks: the Free plan stores up to 2 notebooks on the platform. Checked
 *   inside `insertNotebook`, so every way of creating one (dialog, dashboard
 *   agent, scheduled tasks) is covered.
 * - AI: each agent request reserves one use before it runs (`reserveAiUse`).
 * - A user's own CloudHike backend (CloudHike Connect) lifts both: notebooks on
 *   their database and requests on their AI key aren't the platform's to limit.
 */

/** Statuses that keep a paid plan's features. `past_due` keeps them while Stripe retries the card. */
const LIVE_STATUSES = new Set(["active", "trialing", "past_due"]);
const UNLIMITED_PREMIUM_EMAIL = "gameplayapp007@gmail.com";

/**
 * TEMPORARY: the `subscriptions`, `backend_connections` and `ai_usage` tables (and the
 * `users` columns this module reads, e.g. `email`/`preferences`) no longer exist — the
 * platform DB was reset for the .NET Clean Architecture migration, and billing hasn't
 * been migrated there yet. Until it is, every read below short-circuits to the Free plan
 * with no limits enforced, instead of querying tables that would throw. Remove this flag
 * (and the early-returns that check it) once billing is rebuilt against the new backend.
 */
const BILLING_BACKEND_AVAILABLE = false;

/**
 * Lifts the AI limit while developing: set `AI_LIMITS_PAUSED=true` in `.env`.
 * Only works under `next dev`; production builds ignore it.
 */
const aiLimitsPaused = () => process.env.NODE_ENV === "development" && process.env.AI_LIMITS_PAUSED === "true";

export class LimitError extends Error {
  constructor(
    readonly kind: LimitKind,
    message: string,
  ) {
    super(message);
    this.name = "LimitError";
  }
}

export const notebookLimitMessage = (limit: number) =>
  `The Free plan includes ${limit} notebooks. Upgrade, or connect your own CloudHike backend, to create more.`;

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

export async function subscriptionOf(userId: string): Promise<SubscriptionRow | null> {
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1);
  return row ?? null;
}

async function hasComplimentaryPremium(userId: string) {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.email, UNLIMITED_PREMIUM_EMAIL)))
    .limit(1);
  return !!user;
}

export function planOf(row: SubscriptionRow | null): PlanId {
  if (!row?.status || !LIVE_STATUSES.has(row.status) || !isPaidPlan(row.plan)) return "free";
  return row.plan;
}

/** What runs on the user's own CloudHike backend (mirrors `aiClientFor` and `storeFor`). */
export async function ownBackendOf(userId: string): Promise<{ ai: boolean; data: boolean }> {
  const [row] = await db
    .select({ dataStatus: backendConnections.dataStatus, secrets: backendConnections.secrets })
    .from(backendConnections)
    .where(eq(backendConnections.userId, userId))
    .limit(1);
  if (!row) return { ai: false, data: false };
  const env = connectEnabled() ? secretsOf(row.secrets) : null;
  return { ai: !!(env?.AI_BASE_URL && env.AI_API_KEY), data: row.dataStatus === "own" };
}

/** The usage counter a plan counts AI requests in, and when it starts over. */
function aiPeriod(plan: PlanId, now = new Date()): { key: string; resetsAt: Date | null } {
  if (PLANS[plan].aiPeriod === "lifetime") return { key: "lifetime", resetsAt: null };
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  return { key: `${y}-${String(m + 1).padStart(2, "0")}`, resetsAt: new Date(Date.UTC(y, m + 1, 1)) };
}

async function aiUsed(userId: string, period: string) {
  const [row] = await db
    .select({ count: aiUsage.count })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.period, period)))
    .limit(1);
  return row?.count ?? 0;
}

/** A database or an open transaction on one. */
type Queryable = Pick<Db, "select" | "execute">;

async function countNotebooks(database: Queryable, userId: string) {
  const [row] = await database.select({ n: count() }).from(notebooks).where(eq(notebooks.userId, userId));
  return Number(row?.n ?? 0);
}

export async function getEntitlements(userId: string): Promise<Entitlements> {
  if (!BILLING_BACKEND_AVAILABLE) {
    const def = PLANS.free;
    return {
      plan: "free",
      complimentary: false,
      status: null,
      periodEnd: null,
      cancelAtPeriodEnd: false,
      billingEnabled: false,
      ownBackend: { ai: false, data: false },
      ai: { used: 0, limit: def.aiLimit, period: def.aiPeriod, resetsAt: null },
      notebooks: { used: 0, limit: def.notebookLimit },
    };
  }

  const [sub, own, complimentary] = await Promise.all([subscriptionOf(userId), ownBackendOf(userId), hasComplimentaryPremium(userId)]);
  const plan = complimentary ? "yearly" : planOf(sub);
  const def = PLANS[plan];
  const period = aiPeriod(plan);

  const [used, notebookCount] = await Promise.all([
    aiUsed(userId, period.key),
    own.data
      ? storeFor(userId)
          .then((s) => countNotebooks(s.db, userId))
          .catch(() => 0)
      : countNotebooks(db, userId),
  ]);

  return {
    plan,
    complimentary,
    status: sub?.status ?? null,
    periodEnd: plan !== "free" ? (sub?.currentPeriodEnd?.toISOString() ?? null) : null,
    cancelAtPeriodEnd: plan !== "free" && !!sub?.cancelAtPeriodEnd,
    billingEnabled: billingEnabled(),
    ownBackend: own,
    ai: {
      used,
      limit: complimentary || own.ai || aiLimitsPaused() ? null : def.aiLimit,
      period: def.aiPeriod,
      resetsAt: period.resetsAt?.toISOString() ?? null,
    },
    notebooks: { used: notebookCount, limit: complimentary || own.data ? null : def.notebookLimit },
  };
}

/* -------------------------------------------------------------------------- */
/* Enforcing                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Throws `LimitError` when the user can't add a notebook on the platform.
 * Call inside the transaction that inserts it: an advisory lock per user makes
 * two creates at once count one after the other.
 */
export async function assertNotebookQuota(tx: Queryable, userId: string) {
  if (!BILLING_BACKEND_AVAILABLE) return;
  if (await hasComplimentaryPremium(userId)) return;
  const plan = planOf(await subscriptionOf(userId));
  const limit = PLANS[plan].notebookLimit;
  if (limit === null) return;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`notebooks:${userId}`}))`);
  if ((await countNotebooks(tx, userId)) >= limit) throw new LimitError("notebooks", notebookLimitMessage(limit));
}

export type AiReservation = { ok: true; release: () => Promise<void> } | { ok: false; error: string };

const noop = async () => {};

/**
 * Takes one AI use before an agent request runs. Atomic: the counter only
 * moves while it's under the limit, so parallel requests can't overshoot.
 * `release` gives the use back when the request failed before doing anything.
 */
export async function reserveAiUse(userId: string): Promise<AiReservation> {
  if (!BILLING_BACKEND_AVAILABLE) return { ok: true, release: noop };
  if (aiLimitsPaused()) return { ok: true, release: noop };
  if (await hasComplimentaryPremium(userId)) return { ok: true, release: noop };

  const own = await ownBackendOf(userId);
  if (own.ai) return { ok: true, release: noop };

  const plan = planOf(await subscriptionOf(userId));
  const limit = PLANS[plan].aiLimit;
  const { key } = aiPeriod(plan);

  const rows = await db
    .insert(aiUsage)
    .values({ userId, period: key, count: 1 })
    .onConflictDoUpdate({
      target: [aiUsage.userId, aiUsage.period],
      set: { count: sql`${aiUsage.count} + 1`, updatedAt: new Date() },
      setWhere: sql`${aiUsage.count} < ${limit}`,
    })
    .returning({ count: aiUsage.count });

  if (!rows.length) {
    const error =
      plan === "free"
        ? `You've used all ${limit} free AI generations. Upgrade, or connect your own CloudHike backend, to keep using AI.`
        : `You've used all ${limit} AI generations for this month. They reset on the 1st, or connect your own CloudHike backend for more.`;
    return { ok: false, error };
  }

  let released = false;
  return {
    ok: true,
    release: async () => {
      if (released) return;
      released = true;
      await db
        .update(aiUsage)
        .set({ count: sql`greatest(${aiUsage.count} - 1, 0)` })
        .where(and(eq(aiUsage.userId, userId), eq(aiUsage.period, key)))
        .catch((err) => console.warn("Couldn't give back an AI use", err));
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Stripe                                                                     */
/* -------------------------------------------------------------------------- */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const NOT_CONFIGURED = "Payments aren't set up on this server yet.";

/** The user's Stripe customer, created on first checkout. */
async function ensureCustomer(user: User): Promise<string> {
  const existing = await subscriptionOf(user.id);
  if (existing?.stripeCustomerId) return existing.stripeCustomerId;

  const customer = await stripe().customers.create(
    { email: user.email, name: user.name ?? undefined, metadata: { userId: user.id } },
    { idempotencyKey: `customer:${user.id}` },
  );
  await db
    .insert(subscriptions)
    .values({ userId: user.id, stripeCustomerId: customer.id })
    .onConflictDoUpdate({ target: subscriptions.userId, set: { stripeCustomerId: customer.id } });
  return customer.id;
}

/** A Stripe Checkout page for a new subscription. Users who already pay switch plans instead. */
export async function createCheckout(user: User, plan: PaidPlanId): Promise<Result<{ url: string }>> {
  const price = priceIdOf(plan);
  if (!billingEnabled() || !price) return { ok: false, error: NOT_CONFIGURED };

  const sub = await subscriptionOf(user.id);
  if (planOf(sub) !== "free") return { ok: false, error: "You already have a subscription. Change your plan from Billing." };

  try {
    const customer = await ensureCustomer(user);
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      allow_promotion_codes: true,
      subscription_data: { metadata: { userId: user.id, plan } },
      metadata: { userId: user.id, plan },
      success_url: `${appOrigin()}/dashboard/settings/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appOrigin()}/dashboard/pricing?checkout=cancelled`,
    });
    if (!session.url) return { ok: false, error: "Stripe didn't return a checkout page." };
    return { ok: true, url: session.url };
  } catch (err) {
    console.error("createCheckout failed", err);
    return { ok: false, error: "Couldn't start checkout. Please try again." };
  }
}

/** Stripe's billing portal: payment methods, invoices, plan changes and cancelling. */
export async function createPortal(userId: string): Promise<Result<{ url: string }>> {
  if (!process.env.STRIPE_SECRET_KEY) return { ok: false, error: NOT_CONFIGURED };
  const sub = await subscriptionOf(userId);
  if (!sub?.stripeCustomerId) return { ok: false, error: "There's no billing account yet. Choose a plan first." };
  try {
    const session = await stripe().billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${appOrigin()}/dashboard/settings/billing`,
    });
    return { ok: true, url: session.url };
  } catch (err) {
    console.error("createPortal failed", err);
    return { ok: false, error: "Couldn't open the billing portal. Please try again." };
  }
}

async function liveSubscription(userId: string) {
  const sub = await subscriptionOf(userId);
  if (!sub?.stripeSubscriptionId || planOf(sub) === "free") return null;
  return sub as SubscriptionRow & { stripeSubscriptionId: string };
}

/** Cancels at the end of the paid period (`cancel: true`), or undoes that. */
export async function setCancelAtPeriodEnd(userId: string, cancel: boolean): Promise<Result> {
  const sub = await liveSubscription(userId);
  if (!sub) return { ok: false, error: "You don't have an active subscription." };
  try {
    const updated = await stripe().subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: cancel });
    await saveSubscription(userId, updated);
    return { ok: true };
  } catch (err) {
    console.error("setCancelAtPeriodEnd failed", err);
    return { ok: false, error: cancel ? "Couldn't cancel. Please try again." : "Couldn't resume. Please try again." };
  }
}

/** Moves a subscription to the other paid plan, prorated. */
export async function changePlan(userId: string, plan: PaidPlanId): Promise<Result> {
  const price = priceIdOf(plan);
  if (!price) return { ok: false, error: NOT_CONFIGURED };
  const sub = await liveSubscription(userId);
  if (!sub) return { ok: false, error: "You don't have an active subscription." };
  if (sub.plan === plan) return { ok: true };
  try {
    const current = await stripe().subscriptions.retrieve(sub.stripeSubscriptionId);
    const item = current.items.data[0];
    if (!item) return { ok: false, error: "Couldn't find your subscription's plan." };
    const updated = await stripe().subscriptions.update(sub.stripeSubscriptionId, {
      items: [{ id: item.id, price }],
      proration_behavior: "create_prorations",
      cancel_at_period_end: false,
      metadata: { userId, plan },
    });
    await saveSubscription(userId, updated);
    return { ok: true };
  } catch (err) {
    console.error("changePlan failed", err);
    return { ok: false, error: "Couldn't change your plan. Please try again." };
  }
}

export type InvoiceSummary = { id: string; date: string; amount: number; currency: string; status: string | null; url: string | null };

export async function listInvoices(userId: string): Promise<InvoiceSummary[]> {
  const sub = await subscriptionOf(userId);
  if (!sub?.stripeCustomerId || !process.env.STRIPE_SECRET_KEY) return [];
  try {
    const list = await stripe().invoices.list({ customer: sub.stripeCustomerId, limit: 12 });
    return list.data
      .filter((i) => i.status !== "draft")
      .map((i) => ({
        id: i.id ?? i.number ?? String(i.created),
        date: new Date(i.created * 1000).toISOString(),
        amount: i.total / 100,
        currency: i.currency,
        status: i.status ?? null,
        url: i.hosted_invoice_url ?? null,
      }));
  } catch (err) {
    console.warn("Couldn't list invoices", err instanceof Error ? err.message : err);
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* Syncing from Stripe                                                        */
/* -------------------------------------------------------------------------- */

const toDate = (s: number | null | undefined) => (s ? new Date(s * 1000) : null);

/** Writes one Stripe subscription onto the user's row. */
async function saveSubscription(userId: string, sub: Stripe.Subscription) {
  const item = sub.items.data[0];
  const plan = planOfPrice(item?.price) ?? "free";
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const values = {
    stripeCustomerId: customerId,
    stripeSubscriptionId: sub.id,
    plan,
    status: sub.status,
    priceId: item?.price.id ?? null,
    currentPeriodStart: toDate(item?.current_period_start),
    currentPeriodEnd: toDate(item?.current_period_end),
    cancelAtPeriodEnd: sub.cancel_at_period_end || !!sub.cancel_at,
  };
  await db
    .insert(subscriptions)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: subscriptions.userId, set: values });
}

/** Which of our users a Stripe customer is. */
async function userOfCustomer(customerId: string, hint?: string | null): Promise<string | null> {
  const [row] = await db.select({ userId: subscriptions.userId }).from(subscriptions).where(eq(subscriptions.stripeCustomerId, customerId)).limit(1);
  if (row) return row.userId;
  const candidate = hint || (await stripe().customers.retrieve(customerId).then((c) => (c.deleted ? null : c.metadata?.userId)));
  if (!candidate) return null;
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, candidate)).limit(1);
  return user?.id ?? null;
}

const RANK: Record<string, number> = { active: 0, trialing: 0, past_due: 1, unpaid: 2, incomplete: 3, paused: 4 };

/**
 * Re-reads a customer's subscriptions from Stripe and stores the one that
 * matters (a live one first, else the newest). Idempotent, so every webhook
 * event can simply call it, in any order.
 */
export async function syncCustomer(customerId: string, userIdHint?: string | null) {
  const userId = await userOfCustomer(customerId, userIdHint);
  if (!userId) {
    console.warn("Stripe customer without a matching user", customerId);
    return;
  }
  const { data } = await stripe().subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  const best = [...data].sort((a, b) => (RANK[a.status] ?? 9) - (RANK[b.status] ?? 9) || b.created - a.created)[0];
  if (best) return saveSubscription(userId, best);

  const values = { stripeCustomerId: customerId, stripeSubscriptionId: null, plan: "free", status: null, priceId: null, currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false };
  await db.insert(subscriptions).values({ userId, ...values }).onConflictDoUpdate({ target: subscriptions.userId, set: values });
}

/** Right after checkout, before the webhook lands: syncs the session's customer if it's this user's. */
export async function syncCheckoutSession(userId: string, sessionId: string) {
  if (!process.env.STRIPE_SECRET_KEY || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return;
  try {
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    if (session.client_reference_id !== userId || !session.customer) return;
    await syncCustomer(typeof session.customer === "string" ? session.customer : session.customer.id, userId);
  } catch (err) {
    console.warn("Couldn't sync the checkout session", err instanceof Error ? err.message : err);
  }
}
