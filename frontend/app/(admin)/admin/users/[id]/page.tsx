import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { AccountBadge, PlanBadge, RunBadge, SubscriptionBadge } from "@/components/admin/badges";
import { StatCard } from "@/components/admin/stat-card";
import { UserActions } from "@/components/admin/user-actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatDateTime, formatUsage } from "@/lib/admin/format";
import { getAdminUser } from "@/lib/admin/service";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "User · Admin · Kai NoteBook" };

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [user, me] = await Promise.all([getAdminUser(id), getCurrentUser()]);
  if (!user) notFound();

  const title = user.name ?? (user.accountType === "Guest" ? "Guest" : "Unnamed user");
  const sub = user.subscription;

  return (
    <>
      <Button variant="ghost" size="sm" className="-ml-2" nativeButton={false} render={<Link href="/admin/users" />}>
        <ArrowLeft data-icon="inline-start" />
        All users
      </Button>

      <header className="flex flex-wrap items-center gap-4">
        <Avatar className="size-14">
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />}
          <AvatarFallback>{title.slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 space-y-1">
          <h2 className="truncate text-xl font-semibold tracking-tight">{title}</h2>
          <p className="truncate text-sm text-muted-foreground">{user.email ?? "No email (a guest)"}</p>
          <div className="flex flex-wrap items-center gap-2">
            <AccountBadge type={user.accountType} role={user.role} />
            <PlanBadge plan={user.plan} complimentary={user.complimentary} />
          </div>
        </div>
      </header>

      <section aria-label="Usage this period" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="AI uses" value={formatUsage(user.ai.used, user.ai.limit)} hint={user.ai.resetsAt ? `Resets ${formatDate(user.ai.resetsAt)}` : undefined} />
        <StatCard label="Task runs" value={formatUsage(user.taskRuns.used, user.taskRuns.limit)} hint={user.taskRuns.resetsAt ? `Resets ${formatDate(user.taskRuns.resetsAt)}` : undefined} />
        <StatCard label="Notebooks" value={user.notebooks} hint="How many, not what is in them" />
        <StatCard label="Scheduled tasks" value={user.tasks} hint={`${user.enabledTasks} running on a schedule`} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Subscription</CardTitle>
          <CardDescription>What Stripe has told us about this account</CardDescription>
        </CardHeader>
        <CardContent>
          {user.role === "Admin" ? (
            <p className="text-sm text-muted-foreground">An admin account: Pro is included and nothing is billed.</p>
          ) : user.complimentaryProUntil && (!sub || sub.status === "None") ? (
            <p className="text-sm text-muted-foreground">Pro given by an admin until {formatDate(user.complimentaryProUntil)}; nothing is billed.</p>
          ) : !sub || sub.status === "None" ? (
            <p className="text-sm text-muted-foreground">No subscription. {sub ? "A checkout was started but nothing was paid." : "This account has never started one."}</p>
          ) : (
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd className="mt-1"><SubscriptionBadge status={sub.status} ending={sub.cancelAtPeriodEnd} /></dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{sub.cancelAtPeriodEnd ? "Ends on" : "Renews on"}</dt>
                <dd className="mt-1">{formatDate(sub.currentPeriodEnd)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Last change</dt>
                <dd className="mt-1">{formatDateTime(sub.updatedAt)}</dd>
              </div>
            </dl>
          )}
        </CardContent>
      </Card>

      <UserActions user={user} isSelf={me?.id === user.id} />

      <Card className="py-0">
        <CardHeader className="pt-4">
          <CardTitle>Recent scheduled runs</CardTitle>
          <CardDescription>The task, when it ran and how it ended</CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Task</TableHead>
              <TableHead>Result</TableHead>
              <TableHead>Started</TableHead>
              <TableHead>Reason</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {user.recentRuns.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  No runs yet.
                </TableCell>
              </TableRow>
            )}
            {user.recentRuns.map((run) => (
              <TableRow key={run.id}>
                <TableCell className="font-medium">
                  {run.taskName}
                  <span className="block text-xs font-normal text-muted-foreground">{run.trigger === "Manual" ? "Run now" : "On schedule"}</span>
                </TableCell>
                <TableCell><RunBadge status={run.status} /></TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(run.createdAt)}</TableCell>
                <TableCell className="max-w-xs truncate text-muted-foreground">{run.error ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <p className="text-xs text-muted-foreground">
        Joined {formatDate(user.createdAt)} · account id <span className="font-mono">{user.id}</span>
      </p>
    </>
  );
}
