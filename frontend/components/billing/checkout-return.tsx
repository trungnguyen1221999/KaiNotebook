"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { toast } from "@/components/ui/toast";
import { confirmCheckout } from "@/lib/billing/actions";

/**
 * Stripe sends the user back to the billing settings with `?checkout=success&checkout_id=...`. This tells the backend to
 * read that checkout, so Pro is on at once without waiting for Stripe's notification, then tidies the address.
 */
export function CheckoutReturn() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const checkoutId = params.get("checkout") === "success" ? params.get("checkout_id") : null;
  const started = useRef<string | null>(null);

  useEffect(() => {
    if (!checkoutId || started.current === checkoutId) return;
    started.current = checkoutId;

    void confirmCheckout(checkoutId).then((result) => {
      if (result.ok) toast.add({ title: "Welcome to Pro", description: "Your payment went through. Enjoy the higher limits.", type: "success" });
      else toast.add({ title: "Payment not confirmed yet", description: result.error, type: "error" });
      router.replace(pathname, { scroll: false });
      router.refresh();
    });
  }, [checkoutId, pathname, router]);

  return null;
}
