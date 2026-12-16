import { Badge } from "@/components/ui/badge";
import type { AccountType, AdminPayment, AdminRun, Role, SubscriptionStatus } from "@/lib/admin/types";
import { cn } from "@/lib/utils";

export function PlanBadge({ plan, complimentary }: { plan: "Free" | "Pro"; complimentary?: boolean }) {
  if (plan === "Free") return <Badge variant="secondary">Free</Badge>;
  return <Badge className="bg-brand text-brand-foreground">{complimentary ? "Pro · complimentary" : "Pro"}</Badge>;
}

const SUBSCRIPTION: Record<SubscriptionStatus, { label: string; className: string }> = {
  Active: { label: "Active", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  PastDue: { label: "Payment failed", className: "bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  Canceled: { label: "Canceled", className: "bg-muted text-muted-foreground" },
  None: { label: "Not paid", className: "bg-muted text-muted-foreground" },
};

export function SubscriptionBadge({ status, ending }: { status: SubscriptionStatus; ending?: boolean }) {
  const { label, className } = SUBSCRIPTION[status];
  return <Badge className={cn(className)}>{ending && status === "Active" ? "Ending" : label}</Badge>;
}

/** An invoice that was collected, was given back (in part or in full), or that Stripe failed to collect. */
export function PaymentBadge({ payment }: { payment: Pick<AdminPayment, "status" | "amount" | "refunded"> }) {
  if (payment.status === "Failed") return <Badge className="bg-destructive/10 text-destructive">Failed</Badge>;
  if (payment.refunded >= payment.amount) return <Badge className="bg-muted text-muted-foreground">Refunded</Badge>;
  if (payment.refunded > 0) return <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400">Part refunded</Badge>;
  return <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">Paid</Badge>;
}

export function AccountBadge({ type, role }: { type: AccountType; role: Role }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge variant="outline">{type}</Badge>
      {role === "Admin" && <Badge variant="secondary">Admin</Badge>}
      {role === "DemoAdmin" && <Badge variant="secondary">Demo</Badge>}
    </span>
  );
}

const RUN: Record<AdminRun["status"], string> = {
  Succeeded: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  Failed: "bg-destructive/10 text-destructive",
  Running: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  Queued: "bg-muted text-muted-foreground",
};

export function RunBadge({ status }: { status: AdminRun["status"] }) {
  return <Badge className={RUN[status]}>{status}</Badge>;
}

/** A service is set up, or it isn't. */
export function ServiceBadge({ on, label, testMode }: { on: boolean; label: string; testMode?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className={cn("size-2 rounded-full", on ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-hidden />
      <span className={on ? "" : "text-muted-foreground"}>{label}</span>
      <span className="sr-only">{on ? "is set up" : "is not set up"}</span>
      {on && testMode && <Badge variant="outline">test mode</Badge>}
    </span>
  );
}
