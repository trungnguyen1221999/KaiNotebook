import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

import { AccountBadge, PlanBadge, SubscriptionBadge } from "@/components/admin/badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount, formatDate } from "@/lib/admin/format";
import { USERS_PAGE_SIZE, listAdminUsers } from "@/lib/admin/service";
import type { UserListQuery } from "@/lib/admin/types";

export const metadata: Metadata = { title: "Users · Admin · Kai NoteBook" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The filters in the address, narrowed to values the backend knows so a hand-edited address can't break the page. */
function readQuery(params: Record<string, string | string[] | undefined>): UserListQuery {
  const pick = (key: string, allowed: string[]) => {
    const value = first(params[key]);
    return value && allowed.includes(value) ? value : undefined;
  };
  const page = Number.parseInt(first(params.page) ?? "1", 10);
  return {
    search: first(params.search)?.trim().slice(0, 100) || undefined,
    accountType: pick("accountType", ["Google", "Guest"]),
    role: pick("role", ["Member", "Admin"]),
    plan: pick("plan", ["free", "pro"]),
    sort: pick("sort", ["newest", "oldest", "email"]),
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

function hrefFor(query: UserListQuery, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...query, page })) if (value !== undefined && value !== "" && !(key === "page" && value === 1)) params.set(key, String(value));
  const text = params.toString();
  return text ? `/admin/users?${text}` : "/admin/users";
}

export default async function AdminUsersPage({ searchParams }: { searchParams: SearchParams }) {
  const query = readQuery(await searchParams);
  const result = await listAdminUsers(query);
  const pages = Math.max(1, Math.ceil(result.total / USERS_PAGE_SIZE));
  const filtered = Boolean(query.search || query.accountType || query.role || query.plan || (query.sort && query.sort !== "newest"));

  return (
    <>
      <form method="get" action="/admin/users" className="flex flex-wrap items-end gap-3">
        <label className="min-w-56 flex-1 space-y-1.5 text-xs font-medium text-muted-foreground">
          Search
          <span className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input name="search" defaultValue={query.search ?? ""} placeholder="Email or name" className="pl-8" maxLength={100} />
          </span>
        </label>
        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
          Account
          <NativeSelect name="accountType" defaultValue={query.accountType ?? ""} className="block">
            <option value="">All</option>
            <option value="Google">Google</option>
            <option value="Guest">Guest</option>
          </NativeSelect>
        </label>
        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
          Plan
          <NativeSelect name="plan" defaultValue={query.plan ?? ""} className="block">
            <option value="">All</option>
            <option value="free">Free</option>
            <option value="pro">Pro</option>
          </NativeSelect>
        </label>
        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
          Role
          <NativeSelect name="role" defaultValue={query.role ?? ""} className="block">
            <option value="">All</option>
            <option value="Member">Member</option>
            <option value="Admin">Admin</option>
          </NativeSelect>
        </label>
        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
          Order
          <NativeSelect name="sort" defaultValue={query.sort ?? "newest"} className="block">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="email">Email A–Z</option>
          </NativeSelect>
        </label>
        <Button type="submit">Apply</Button>
        {filtered && (
          <Button variant="ghost" nativeButton={false} render={<Link href="/admin/users" />}>
            Clear
          </Button>
        )}
      </form>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {formatCount(result.total)} {result.total === 1 ? "user" : "users"}
        {filtered ? " match" : ""}
      </p>

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Account</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Subscription</TableHead>
              <TableHead className="text-right">Notebooks</TableHead>
              <TableHead className="text-right">Tasks</TableHead>
              <TableHead>Joined</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  No users match.
                </TableCell>
              </TableRow>
            )}
            {result.items.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <Link href={`/admin/users/${u.id}`} className="block font-medium hover:underline">
                    {u.name ?? (u.accountType === "Guest" ? "Guest" : "—")}
                  </Link>
                  <span className="block text-xs text-muted-foreground">{u.email ?? `id ${u.id.slice(0, 8)}`}</span>
                </TableCell>
                <TableCell>
                  <AccountBadge type={u.accountType} role={u.role} />
                </TableCell>
                <TableCell>
                  <PlanBadge plan={u.plan} complimentary={u.role === "Admin"} />
                </TableCell>
                <TableCell>{u.subscriptionStatus && u.subscriptionStatus !== "None" ? <SubscriptionBadge status={u.subscriptionStatus} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                <TableCell className="text-right tabular-nums">{u.notebooks}</TableCell>
                <TableCell className="text-right tabular-nums">{u.tasks}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(u.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Page {result.page} of {pages}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={result.page <= 1} nativeButton={false} render={<Link href={hrefFor(query, result.page - 1)} aria-disabled={result.page <= 1} />}>
              <ChevronLeft data-icon="inline-start" />
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={result.page >= pages} nativeButton={false} render={<Link href={hrefFor(query, result.page + 1)} aria-disabled={result.page >= pages} />}>
              Next
              <ChevronRight data-icon="inline-end" />
            </Button>
          </div>
        </nav>
      )}
    </>
  );
}
