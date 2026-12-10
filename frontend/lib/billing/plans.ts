/**
 * The plans on the Pricing page and the limits the server enforces
 * (lib/billing/service.ts). Safe to import from client components.
 *
 * One "AI use" is one request to an AI agent on the platform's AI: a message
 * to the notebook or dashboard agent, or one scheduled-task run. Requests made
 * on a user's own CloudHike AI (CloudHike Connect) aren't counted.
 */

export type PlanId = "free" | "monthly" | "yearly";
export type PaidPlanId = Exclude<PlanId, "free">;

export type Plan = {
  id: PlanId;
  name: string;
  /** Price in US dollars per `interval`. */
  price: number;
  interval: "month" | "year" | null;
  tagline: string;
  /** Max notebooks stored on the platform; null = unlimited. */
  notebookLimit: number | null;
  /** AI uses per `aiPeriod`. */
  aiLimit: number;
  /** "lifetime": a one-time allowance; "month": resets on the 1st (UTC). */
  aiPeriod: "lifetime" | "month";
  features: string[];
};

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    price: 0,
    interval: null,
    tagline: "Kick the tires, no card required.",
    notebookLimit: 2,
    aiLimit: 5,
    aiPeriod: "lifetime",
    features: ["Up to 2 notebooks", "5 AI generations", "All page templates", "Share notebooks", "Unlimited with your own CloudHike backend"],
  },
  monthly: {
    id: "monthly",
    name: "Monthly",
    price: 5,
    interval: "month",
    tagline: "Everything, billed monthly, no surprises.",
    notebookLimit: null,
    aiLimit: 20,
    aiPeriod: "month",
    features: ["Unlimited notebooks", "20 AI-generated pages per month", "Scheduled AI tasks", "Cloud browser research", "Cancel anytime"],
  },
  yearly: {
    id: "yearly",
    name: "Yearly",
    price: 39.99,
    interval: "year",
    tagline: "Same stuff, nicer price, one bill a year.",
    notebookLimit: null,
    aiLimit: 30,
    aiPeriod: "month",
    features: ["Unlimited notebooks", "30 AI-generated pages per month", "Scheduled AI tasks", "Cloud browser research", "Priority support"],
  },
};

export const PAID_PLANS: PaidPlanId[] = ["monthly", "yearly"];

export const isPaidPlan = (id: string): id is PaidPlanId => id === "monthly" || id === "yearly";

/** How much the yearly plan saves against twelve months of the monthly one, in whole percent. */
export const YEARLY_SAVINGS = Math.round((1 - PLANS.yearly.price / (PLANS.monthly.price * 12)) * 100);

export const formatPrice = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/** What the client knows about a user's plan and usage; built by `getEntitlements`. */
export type Entitlements = {
  plan: PlanId;
  /** The paid tier is granted without a Stripe subscription. */
  complimentary: boolean;
  /** Stripe's subscription status, when there is a subscription. */
  status: string | null;
  /** When the paid plan renews (or ends, with `cancelAtPeriodEnd`). ISO string. */
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Payments are configured on this server. */
  billingEnabled: boolean;
  /** What runs on the user's own CloudHike backend, outside the platform's limits. */
  ownBackend: { ai: boolean; data: boolean };
  /** `limit: null` means unlimited. */
  ai: { used: number; limit: number | null; period: "lifetime" | "month"; resetsAt: string | null };
  notebooks: { used: number; limit: number | null };
};

export type LimitKind = "ai" | "notebooks";

export const aiExhausted = (e: Entitlements | null) => !!e && e.ai.limit !== null && e.ai.used >= e.ai.limit;
export const notebooksExhausted = (e: Entitlements | null) => !!e && e.notebooks.limit !== null && e.notebooks.used >= e.notebooks.limit;
