"use client";

import { useTransition } from "react";
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { syncPayments } from "@/lib/admin/actions";
import { DEMO_DISABLED, useIsDemo } from "@/components/admin/demo-context";

/** Reads every customer's subscription, invoices and refunds from Stripe and fills in what the app is missing. Safe to press again. */
export function SyncPaymentsButton() {
  const demo = useIsDemo();
  const [pending, start] = useTransition();

  const run = () =>
    start(async () => {
      const result = await syncPayments().catch(() => null);
      if (!result) return void toast.add({ title: "Couldn't sync with Stripe", description: "Please try again.", type: "error" });
      if (!result.ok) return void toast.add({ title: "Couldn't sync with Stripe", description: result.error, type: "error" });

      const r = result.result;
      const parts = [
        `${r.checked} ${r.checked === 1 ? "subscription" : "subscriptions"} checked`,
        r.subscriptionsUpdated > 0 && `${r.subscriptionsUpdated} updated`,
        r.paymentsAdded > 0 && `${r.paymentsAdded} ${r.paymentsAdded === 1 ? "payment" : "payments"} added`,
        r.refundsRecorded > 0 && `${r.refundsRecorded} ${r.refundsRecorded === 1 ? "refund" : "refunds"} recorded`,
      ].filter(Boolean);
      const notes = [r.failed > 0 && `${r.failed} couldn't be read from Stripe.`, r.more && "There are more subscriptions: sync again for the rest."].filter(Boolean);
      toast.add({
        title: r.subscriptionsUpdated + r.paymentsAdded + r.refundsRecorded > 0 ? "Synced with Stripe" : "Already up to date",
        description: [parts.join(", ") + ".", ...notes].join(" "),
        type: r.failed > 0 ? "error" : "success",
      });
    });

  return (
    <Button variant="outline" size="sm" onClick={run} disabled={pending || demo} title={demo ? DEMO_DISABLED : undefined}>
      <RefreshCw data-icon="inline-start" className={pending ? "animate-spin" : undefined} />
      {pending ? "Syncing…" : "Sync from Stripe"}
    </Button>
  );
}
