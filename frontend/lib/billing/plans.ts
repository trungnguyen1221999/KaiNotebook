/**
 * The plans on the Pricing page and the limits the backend enforces. The backend (`PlanCatalog`) is the source of
 * truth; the numbers in `LIMITS` only feed the marketing copy, so keep them the same. Safe to import from client components.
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

/** What each plan includes; null is unlimited. */
export const LIMITS = {
  free: { notebooks: 5, aiUses: 20, tasks: 2 },
  paid: { notebooks: null, aiUses: null, tasks: 50 },
} as const;

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    price: 0,
    interval: null,
    tagline: "Everything you need to get started, no card required.",
    features: [
      `Up to ${LIMITS.free.notebooks} notebooks`,
      `${LIMITS.free.aiUses} AI uses a month (chat and Explain)`,
      `${LIMITS.free.tasks} scheduled tasks`,
      "All page templates",
      "Share notebooks",
    ],
  },
  paid: {
    id: "paid",
    name: "Pro",
    price: 29.99,
    interval: "month",
    tagline: "No limits on notebooks or AI, and tasks that run themselves.",
    features: ["Unlimited notebooks", "Unlimited AI", `Up to ${LIMITS.paid.tasks} scheduled tasks`, "Everything in Free", "Cancel anytime"],
  },
};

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
};

export type LimitKind = "ai" | "notebooks" | "tasks";

export const aiExhausted = (e: Entitlements | null) => !!e && (!e.canUseAi || (e.ai.limit !== null && e.ai.used >= e.ai.limit));
export const notebooksExhausted = (e: Entitlements | null) => !!e && e.notebooks.limit !== null && e.notebooks.used >= e.notebooks.limit;
