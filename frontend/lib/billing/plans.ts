/**
 * The plans on the Pricing page and the limits the backend enforces. The numbers live in the backend's `appsettings.json`
 * (`Plans` section) and reach this app through the API, so no limit is written down here. Safe to import from client components.
 *
 * One "AI use" is a chat message to the notebook agent, an Explain, or a voice-note session. Scheduled tasks have their
 * own limit: how many can exist at once.
 */

export type PlanId = "free" | "paid";

export type Plan = {
  id: PlanId;
  name: string;
  /** Price in US dollars per `interval`. */
  price: number;
  interval: "month" | null;
  tagline: string;
  features: string[];
};

/** What one plan allows; null is unlimited. Mirrors the backend's `PlanLimitsDto`. */
export type PlanLimits = { notebooks: number | null; aiUsesPerMonth: number | null; tasks: number };

/** Both plans' limits and the paid price, as the backend reads them from `appsettings.json` (`GET /api/plans`). */
export type PlansConfig = { free: PlanLimits; paid: PlanLimits; paidPriceUsd: number };

export const PLAN_NAMES: Record<PlanId, string> = { free: "Free", paid: "Pro" };

const noun = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const notebooksOf = (n: number | null) => (n === null ? "Unlimited notebooks" : `Up to ${noun(n, "notebook")}`);
const aiOf = (n: number | null) => (n === null ? "Unlimited AI" : `${n} AI uses a month (chat and Explain)`);
const tasksOf = (n: number) => `Up to ${noun(n, "scheduled task")}`;

/** The plan cards, with every number taken from `config`. */
export function buildPlans(config: PlansConfig): Record<PlanId, Plan> {
  return {
    free: {
      id: "free",
      name: PLAN_NAMES.free,
      price: 0,
      interval: null,
      tagline: "Everything you need to get started, no card required.",
      features: [
        notebooksOf(config.free.notebooks),
        aiOf(config.free.aiUsesPerMonth),
        tasksOf(config.free.tasks),
        "All page templates",
        "Share notebooks",
      ],
    },
    paid: {
      id: "paid",
      name: PLAN_NAMES.paid,
      price: config.paidPriceUsd,
      interval: "month",
      tagline: "No limits on notebooks or AI, and tasks that run themselves.",
      features: [
        notebooksOf(config.paid.notebooks),
        aiOf(config.paid.aiUsesPerMonth),
        tasksOf(config.paid.tasks),
        "Everything in Free",
        "Cancel anytime",
      ],
    },
  };
}

/** One line on what a plan includes. */
export function describePlan(limits: PlanLimits): string {
  const notebooks = limits.notebooks === null ? "Unlimited notebooks" : noun(limits.notebooks, "notebook");
  const ai = limits.aiUsesPerMonth === null ? "unlimited AI" : `${noun(limits.aiUsesPerMonth, "AI use")} a month`;
  return `${notebooks}, ${ai} and up to ${noun(limits.tasks, "scheduled task")}.`;
}

/** Flip once Stripe checkout is wired up; until then the upgrade buttons say it's coming soon. */
export const PAYMENTS_ENABLED = false;

export const formatPrice = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/** What the client knows about a user's plan and usage; read from the backend by `getEntitlements`. */
export type Entitlements = {
  plan: PlanId;
  /** The paid plan is granted without paying (an admin). */
  complimentary: boolean;
  /** Guests have to sign in with Google before they can use AI. */
  canUseAi: boolean;
  /** `limit: null` means unlimited. */
  ai: { used: number; limit: number | null; resetsAt: string | null };
  notebooks: { used: number; limit: number | null };
  tasks: { used: number; limit: number | null };
  plans: PlansConfig;
};

export type LimitKind = "ai" | "notebooks" | "tasks";

export const aiExhausted = (e: Entitlements | null) => !!e && (!e.canUseAi || (e.ai.limit !== null && e.ai.used >= e.ai.limit));
export const notebooksExhausted = (e: Entitlements | null) => !!e && e.notebooks.limit !== null && e.notebooks.used >= e.notebooks.limit;
