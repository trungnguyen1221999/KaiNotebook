import type { Metadata } from "next";
import { Cloud, ExternalLink, Receipt } from "lucide-react";
import Link from "next/link";

import { SearchParamToast } from "@/components/billing/search-param-toast";
import { PlanCard } from "@/components/settings/plan-card";
import { SettingsSection } from "@/components/settings/section";
import { UsageMeter } from "@/components/settings/usage-meter";
import { requireUser } from "@/lib/auth/session";
import { PLANS } from "@/lib/billing/plans";
import { getEntitlements, listInvoices, syncCheckoutSession } from "@/lib/billing/service";

export const metadata: Metadata = { title: "Plan & billing · Settings · Kai NoteBook" };

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function BillingSettingsPage({ searchParams }: { searchParams: Promise<{ checkout?: string; session_id?: string }> }) {
  const [user, params] = await Promise.all([requireUser("/dashboard/settings/billing"), searchParams]);
  // Back from Stripe Checkout: sync now so the new plan shows before the webhook arrives.
  if (params.checkout === "success" && params.session_id) await syncCheckoutSession(user.id, params.session_id);

  const [entitlements, invoices] = await Promise.all([getEntitlements(user.id), listInvoices(user.id)]);
  const { ai, notebooks, ownBackend } = entitlements;
  const resets = entitlements.complimentary ? "Unlimited premium access" : ai.resetsAt ? `Resets ${dateFormat.format(new Date(ai.resetsAt))}` : "One-time allowance";

  return (
    <>
      <SearchParamToast
        param="checkout"
        drop={["session_id"]}
        toasts={{ success: { title: "Welcome aboard!", description: "Your subscription is active.", type: "success" } }}
      />

      <PlanCard entitlements={entitlements} />

      <SettingsSection title="Usage" description="What your plan includes, and how much you've used.">
        <div className="grid gap-4 sm:grid-cols-2">
          <UsageMeter
            label={ai.period === "month" ? "AI generations this month" : "AI generations"}
            used={ai.used}
            limit={ai.limit}
            hint={ownBackend.ai ? "Running on your own CloudHike AI" : resets}
          />
          <UsageMeter
            label="Notebooks"
            used={notebooks.used}
            limit={notebooks.limit}
            hint={ownBackend.data ? "Stored on your own CloudHike backend" : notebooks.limit === null ? "Unlimited on your plan" : `${PLANS.free.name} plan limit`}
          />
        </div>
        {!ownBackend.ai && !ownBackend.data && (
          <Link
            href="/dashboard/settings/connect"
            className="mt-4 flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Cloud className="size-4 shrink-0 text-brand-accent" />
            Connect your own CloudHike backend to lift these limits.
          </Link>
        )}
      </SettingsSection>

      <SettingsSection title="Invoices" description="Receipts for your payments.">
        {invoices.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
            <Receipt className="size-5 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No invoices yet.</p>
          </div>
        ) : (
          <ul className="divide-y rounded-xl border">
            {invoices.map((inv) => (
              <li key={inv.id} className="flex items-center gap-4 px-4 py-3 text-sm">
                <span className="w-28 shrink-0 text-muted-foreground">{dateFormat.format(new Date(inv.date))}</span>
                <span className="flex-1 font-medium tabular-nums">
                  {new Intl.NumberFormat("en-US", { style: "currency", currency: inv.currency.toUpperCase() }).format(inv.amount)}
                </span>
                <span
                  className={
                    inv.status === "paid"
                      ? "rounded-full bg-emerald-500/10 px-2 text-xs leading-5 font-medium text-emerald-700 capitalize dark:text-emerald-400"
                      : "rounded-full bg-muted px-2 text-xs leading-5 font-medium text-muted-foreground capitalize"
                  }
                >
                  {inv.status ?? "—"}
                </span>
                {inv.url && (
                  <a href={inv.url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground" aria-label="View invoice">
                    <ExternalLink className="size-4" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
    </>
  );
}
