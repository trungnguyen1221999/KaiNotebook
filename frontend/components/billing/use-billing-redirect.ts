"use client";

import { useCallback, useState } from "react";

import { toast } from "@/components/ui/toast";
import { openBillingPortal, startCheckout } from "@/lib/billing/actions";

/**
 * Sends the browser to Stripe to pay for Pro (`checkout`) or to manage the subscription (`portal`). The backend decides
 * who may pay and builds the Stripe page; this only goes where it says, or shows why it couldn't.
 */
export function useBillingRedirect() {
  const [pending, setPending] = useState<"checkout" | "portal" | null>(null);

  const go = useCallback(async (kind: "checkout" | "portal") => {
    setPending(kind);
    const result = await (kind === "checkout" ? startCheckout() : openBillingPortal());
    if (result.ok) {
      window.location.assign(result.url);
      return;
    }
    toast.add({ title: kind === "checkout" ? "Couldn't start the payment" : "Couldn't open billing", description: result.error, type: "error" });
    setPending(null);
  }, []);

  return { pending, checkout: () => go("checkout"), portal: () => go("portal") };
}
