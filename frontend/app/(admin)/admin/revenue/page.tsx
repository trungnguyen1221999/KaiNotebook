import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";

import { SubscriptionBadge } from "@/components/admin/badges";
import { StatCard } from "@/components/admin/stat-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount, formatDate, formatMoney } from "@/lib/admin/format";
import { getAdminRevenue } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Revenue · Admin · Kai NoteBook" };

export default async function AdminRevenuePage() {
  const r = await getAdminRevenue();
  const stripe = `https://dashboard.stripe.com/${r.paymentsTestMode ? "test/" : ""}subscriptions`;

  return (
    <>
      {r.paymentsTestMode && (
        <Alert>
          <AlertDescription>Payments are in Stripe&apos;s test mode: these subscriptions are made with test cards and no real money moves.</AlertDescription>
        </Alert>
      )}
      {!r.paymentsEnabled && (
        <Alert>
          <AlertDescription>Payments are not set up, so nobody can subscribe yet.</AlertDescription>
        </Alert>
      )}

      <section aria-label="Revenue" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Monthly recurring revenue" value={formatMoney(r.monthlyRecurringRevenue, r.currency)} hint={`Paid-up subscriptions × ${formatMoney(r.price, r.currency)}`} />
        <StatCard label="After cancellations" value={formatMoney(r.mrrAfterEndings, r.currency)} hint="Without the ones set to end this period" />
        <StatCard label="Active" value={formatCount(r.active)} hint="Paying and renewing" />
        <StatCard label="Ending" value={formatCount(r.endingAtPeriodEnd)} hint="Cancelled, still Pro until the period ends" />
        <StatCard label="Payment failed" value={formatCount(r.pastDue)} hint="Stripe is retrying the card" tone={r.pastDue > 0 ? "warn" : "default"} />
        <StatCard label="Cancelled, last 30 days" value={formatCount(r.canceledLast30Days)} />
      </section>

      <Card className="py-0">
        <CardHeader className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Subscriptions</CardTitle>
              <CardDescription>Most recently changed first. Payments and refunds themselves live in Stripe.</CardDescription>
            </div>
            <Button variant="outline" size="sm" nativeButton={false} render={<a href={stripe} target="_blank" rel="noreferrer" />}>
              Open in Stripe
              <ExternalLink data-icon="inline-end" />
            </Button>
          </div>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Next payment or end</TableHead>
              <TableHead>Last change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {r.subscriptions.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  No subscriptions yet.
                </TableCell>
              </TableRow>
            )}
            {r.subscriptions.map((s) => (
              <TableRow key={s.userId}>
                <TableCell>
                  <Link href={`/admin/users/${s.userId}`} className="font-medium hover:underline">
                    {s.email ?? s.userId.slice(0, 8)}
                  </Link>
                </TableCell>
                <TableCell><SubscriptionBadge status={s.status} ending={s.cancelAtPeriodEnd} /></TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(s.currentPeriodEnd)}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(s.updatedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
