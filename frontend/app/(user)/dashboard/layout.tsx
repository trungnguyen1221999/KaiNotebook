import Link from "next/link";
import { Plus } from "lucide-react";

import { Logo } from "@/components/auth/logo";
import { BillingProvider } from "@/components/billing/billing-provider";
import { UpgradeButton } from "@/components/billing/upgrade-button";
import { AccountProvider } from "@/components/dashboard/account-context";
import { DashboardSearch, DashboardTabs } from "@/components/dashboard/dashboard-tabs";
import { UserMenu } from "@/components/shelf/user-menu";
import {
  CreateNotebookButton,
  CreateNotebookProvider,
} from "@/components/notebooks/create-notebook-dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserRealtime } from "@/components/realtime/user-realtime";
import { Toaster } from "@/components/ui/toast";
import { requireUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/billing/service";
import { getPublishedTemplates } from "@/lib/notebooks/queries";
import { CustomTemplatesProvider } from "@/components/templates/custom-templates-context";
import { dashboardCounts } from "@/lib/scheduler/service";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/dashboard");
  const [counts, entitlements, templates] = await Promise.all([
    dashboardCounts().catch(() => ({ notebooks: 0, tasks: 0, running: 0 })),
    getEntitlements(),
    getPublishedTemplates(),
  ]);

  return (
    <Toaster>
      <AccountProvider guest={user.accountType === "Guest"}>
        <BillingProvider initial={entitlements}>
          <CustomTemplatesProvider offered={templates}>
          <CreateNotebookProvider>
            <div className="min-h-[calc(100svh-var(--site-bar-h))] bg-background">
              <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-lg">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-3 px-4 pt-3 sm:px-6">
                  <Link href="/dashboard" className="mr-auto rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <Logo />
                  </Link>

                  <DashboardSearch className="order-last w-full md:order-none md:w-72 lg:w-80" />

                  {entitlements.plan === "free" && <UpgradeButton />}

                  <ThemeToggle />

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
              <UserRealtime refresh />
            </div>
          </CreateNotebookProvider>
          </CustomTemplatesProvider>
        </BillingProvider>
      </AccountProvider>
    </Toaster>
  );
}
