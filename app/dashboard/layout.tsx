import Link from "next/link";
import { after } from "next/server";
import { Plus } from "lucide-react";

import { Logo } from "@/components/auth/logo";
import { BillingProvider } from "@/components/billing/billing-provider";
import { UpgradeButton } from "@/components/billing/upgrade-button";
import { CloudHikeConnectButton } from "@/components/dashboard/cloudhike-connect";
import { AgentToggleButton, DashboardAgentProvider } from "@/components/dashboard/dashboard-agent";
import { DashboardSearch, DashboardTabs } from "@/components/dashboard/dashboard-tabs";
import { UserMenu } from "@/components/shelf/user-menu";
import {
  CreateNotebookButton,
  CreateNotebookProvider,
} from "@/components/notebooks/create-notebook-dialog";
import { Toaster } from "@/components/ui/toast";
import { requireUser } from "@/lib/auth/session";
import { ensureMoveStarted } from "@/lib/backend/move";
import { backendSummary } from "@/lib/backend/service";
import { getEntitlements } from "@/lib/billing/service";
import { dashboardCounts } from "@/lib/scheduler/service";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/dashboard");
  const [counts, backend, entitlements] = await Promise.all([
    // An unreachable own backend shouldn't take the whole dashboard down.
    dashboardCounts(user.id).catch(() => ({ notebooks: 0, tasks: 0, running: 0 })),
    backendSummary(user.id),
    getEntitlements(user.id),
  ]);
  // Connected but not moved yet (e.g. the server restarted mid-wait): finish it in the background.
  if (backend.movePending) after(() => ensureMoveStarted(user.id));

  return (
    <Toaster>
      <BillingProvider initial={entitlements}>
      <CreateNotebookProvider>
        <DashboardAgentProvider>
          <div className="min-h-svh bg-background">
            <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-lg">
              <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-3 px-4 pt-3 sm:px-6">
                <Link href="/dashboard" className="mr-auto rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <Logo />
                </Link>

                <DashboardSearch className="order-last w-full md:order-none md:w-72 lg:w-80" />

                {entitlements.plan === "free" && <UpgradeButton />}

                <CloudHikeConnectButton summary={backend} />

                <AgentToggleButton />

                <CreateNotebookButton size="lg" className="rounded-xl px-3">
                  <Plus data-icon="inline-start" />
                  <span className="hidden sm:inline">Create notebook</span>
                  <span className="sr-only sm:hidden">Create notebook</span>
                </CreateNotebookButton>

                <UserMenu name={user.name} email={user.email} image={user.image} plan={entitlements.plan} />
              </div>
              <div className="mx-auto mt-2 max-w-7xl px-2 sm:px-4">
                <DashboardTabs counts={counts} />
              </div>
            </header>

            {children}
          </div>
        </DashboardAgentProvider>
      </CreateNotebookProvider>
      </BillingProvider>
    </Toaster>
  );
}
