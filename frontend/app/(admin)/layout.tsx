import { AdminHeader } from "@/components/admin/admin-header";
import { AdminNav } from "@/components/admin/admin-nav";
import { DemoBanner } from "@/components/admin/demo-banner";
import { DemoProvider } from "@/components/admin/demo-context";
import { Toaster } from "@/components/ui/toast";
import { requireAdmin } from "@/lib/admin/service";
import { getAuthOptions } from "@/lib/auth/options";

// Only an admin gets in: the backend says who is one (from the database), and also refuses every /api/admin call from anyone else.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await requireAdmin();
  const demoHours = me.isDemo ? (await getAuthOptions()).adminDemoHours : 0;

  return (
    <Toaster>
      <DemoProvider isDemo={me.isDemo}>
      <AdminHeader name={me.name} email={me.email} image={me.avatarUrl} isDemo={me.isDemo} />
      <main className="mx-auto max-w-6xl px-4 pt-8 pb-20 sm:px-6 sm:pt-10">
        {me.isDemo && <DemoBanner hours={demoHours} />}
        <div className="mb-8">
          <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">Users, revenue, visitors and plans, platform-wide. Counts and account details only, never anyone&apos;s notebooks.</p>
        </div>
        <div className="flex flex-col gap-8 md:flex-row md:gap-10">
          <AdminNav />
          <div className="min-w-0 flex-1 space-y-6">{children}</div>
        </div>
      </main>
      </DemoProvider>
    </Toaster>
  );
}
