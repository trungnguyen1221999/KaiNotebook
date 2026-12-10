import { AdminNav } from "@/components/admin/admin-nav";

// Scaffold only: no admin-role check yet. Gate this behind an admin role once
// the backend exposes one.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-8 pb-20 sm:px-6 sm:pt-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-1 text-sm text-muted-foreground">Revenue, users and plans, platform-wide.</p>
      </div>
      <div className="flex flex-col gap-8 md:flex-row md:gap-10">
        <AdminNav />
        <div className="min-w-0 flex-1 space-y-6">{children}</div>
      </div>
    </main>
  );
}
