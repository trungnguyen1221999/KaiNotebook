import type { Metadata } from "next";

import { GoogleButton } from "@/components/auth/google-button";
import { PlanCard } from "@/components/settings/plan-card";
import { CheckoutReturn } from "@/components/billing/checkout-return";
import { SettingsSection } from "@/components/settings/section";
import { UsageMeter } from "@/components/settings/usage-meter";
import { requireUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/billing/service";

export const metadata: Metadata = { title: "Plan & billing · Settings · Kai NoteBook" };

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function BillingSettingsPage() {
  await requireUser("/dashboard/settings/billing");
  const entitlements = await getEntitlements();
  const { ai, notebooks, taskRuns } = entitlements;

  return (
    <>
      <CheckoutReturn />
      <PlanCard entitlements={entitlements} />

      {!entitlements.canUseAi && (
        <SettingsSection title="Sign in with Google" description="AI, scheduled tasks and voice notes need a Google account. Everything you made as a guest stays with you.">
          <div className="max-w-xs">
            <GoogleButton next="/dashboard/settings/billing" label="Sign in with Google" />
          </div>
        </SettingsSection>
      )}

      <SettingsSection title="Usage" description="What your plan includes, and how much you've used.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <UsageMeter
            label="AI uses"
            used={ai.used}
            limit={ai.limit}
            hint={ai.limit === null ? "Unlimited on your plan" : ai.resetsAt ? `Resets ${dateFormat.format(new Date(ai.resetsAt))}` : undefined}
          />
          <UsageMeter label="Notebooks" used={notebooks.used} limit={notebooks.limit} hint={notebooks.limit === null ? "Unlimited on your plan" : undefined} />
          <UsageMeter
            label="Scheduled runs"
            used={taskRuns.used}
            limit={taskRuns.limit}
            hint={taskRuns.limit === null ? "Unlimited on your plan" : taskRuns.resetsAt ? `Resets ${dateFormat.format(new Date(taskRuns.resetsAt))}` : undefined}
          />
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Each time a scheduled task runs, on its schedule or with Run now, it uses one scheduled run. A run that fails isn&apos;t counted, and a task whose runs are used up waits for the next period.
        </p>
      </SettingsSection>
    </>
  );
}
