"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

import { UpgradeDialog } from "@/components/billing/upgrade-dialog";
import type { Entitlements, LimitKind } from "@/lib/billing/plans";

/** Why the upgrade dialog opened: a limit was hit, the user asked to upgrade, or AI needs a Google account. */
export type UpgradeReason = LimitKind | "upgrade" | "signin";

type BillingContext = {
  /** The user's plan and usage; null outside a provider. */
  entitlements: Entitlements | null;
  openUpgrade: (reason?: UpgradeReason) => void;
  /** Counts one AI request the server accepted, so meters stay current without a reload. */
  noteAiUse: () => void;
  /** The server refused an AI request for the plan's limit. */
  markAiExhausted: () => void;
};

const Ctx = createContext<BillingContext | null>(null);

const FALLBACK: BillingContext = { entitlements: null, openUpgrade: () => {}, noteAiUse: () => {}, markAiExhausted: () => {} };

/** Plan limits are enforced by the backend; this mirrors them so the UI can say so up front. */
export function useBilling() {
  return useContext(Ctx) ?? FALLBACK;
}

/**
 * Mount where AI or notebook creation is offered (dashboard, notebook pages),
 * with the user's entitlements from `getEntitlements`. Local changes reset
 * whenever the server sends fresh ones.
 */
export function BillingProvider({ initial, children }: { initial: Entitlements; children: React.ReactNode }) {
  const [local, setLocal] = useState({ base: initial, value: initial });
  const entitlements = local.base === initial ? local.value : initial;
  const [dialog, setDialog] = useState<{ open: boolean; reason: UpgradeReason }>({ open: false, reason: "upgrade" });

  const update = useCallback(
    (fn: (e: Entitlements) => Entitlements) =>
      setLocal((prev) => {
        const current = prev.base === initial ? prev.value : initial;
        return { base: initial, value: fn(current) };
      }),
    [initial],
  );

  // Stable callbacks: the agent chat lists them as dependencies. A guest asking for AI needs to sign in, not to upgrade.
  const openUpgrade = useCallback(
    (reason: UpgradeReason = "upgrade") => setDialog({ open: true, reason: reason === "ai" && !initial.canUseAi ? "signin" : reason }),
    [initial.canUseAi],
  );
  const noteAiUse = useCallback(
    () => update((e) => (e.ai.limit === null ? e : { ...e, ai: { ...e.ai, used: Math.min(e.ai.used + 1, e.ai.limit) } })),
    [update],
  );
  const markAiExhausted = useCallback(() => update((e) => (e.ai.limit === null ? e : { ...e, ai: { ...e.ai, used: e.ai.limit } })), [update]);

  const value = useMemo<BillingContext>(
    () => ({ entitlements, openUpgrade, noteAiUse, markAiExhausted }),
    [entitlements, openUpgrade, noteAiUse, markAiExhausted],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <UpgradeDialog
        open={dialog.open}
        reason={dialog.reason}
        entitlements={entitlements}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
      />
    </Ctx.Provider>
  );
}
