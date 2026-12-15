import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, ExternalLink, ReceiptText, Undo2 } from "lucide-react";

import { AutoRefresh } from "@/components/admin/auto-refresh";
import { PaymentBadge, SubscriptionBadge } from "@/components/admin/badges";
import { DateRangePicker } from "@/components/admin/date-range-picker";
import { Delta } from "@/components/admin/delta";
import { RevenueChart } from "@/components/admin/revenue-chart";
import { StatCard } from "@/components/admin/stat-card";
import { SyncPaymentsButton } from "@/components/admin/sync-payments-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount, formatDate, formatDateTime, formatMoney, formatSubscriptionPrice } from "@/lib/admin/format";
import { isIsoDay, parseCompare } from "@/lib/admin/range";
import { getAdminRevenue } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Revenue · Admin · Kai NoteBook" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminRevenuePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const from = first(params.from);
  const to = first(params.to);
  const compare = parseCompare(first(params.compare));
  const refresh = first(params.refresh) === "1";
  // Anything that isn't a day is dropped, so the backend's default (the last 30 days) applies.
  const r = await getAdminRevenue({ from: isIsoDay(from) ? from : undefined, to: isIsoDay(to) ? to : undefined, compare });
  const { current: c, previous: p } = r;
  const stripe = (path: string) => `https://dashboard.stripe.com/${r.paymentsTestMode ? "test/" : ""}${path}`;
  const money = (amount: number) => formatMoney(amount, r.currency);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Revenue</h2>
          <p className="text-sm text-muted-foreground">
            {r.compareFrom && r.compareTo
              ? `Compared with ${r.compareFrom === r.compareTo ? formatDate(r.compareFrom) : `${formatDate(r.compareFrom)} – ${formatDate(r.compareTo)}`}.`
              : "Not compared with another period."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <AutoRefresh on={refresh} />
          <SyncPaymentsButton />
          <DateRangePicker from={r.from} to={r.to} compare={compare} today={new Date().toISOString().slice(0, 10)} />
        </div>
      </div>

      {r.paymentsTestMode && (
        <Alert>
          <AlertDescription>Payments are in Stripe&apos;s test mode: these payments are made with test cards and no real money moves.</AlertDescription>
        </Alert>
      )}
      {!r.paymentsEnabled && (
        <Alert>
          <AlertDescription>Payments are not set up, so nobody can subscribe yet.</AlertDescription>
        </Alert>
      )}
      {r.subscriptionsNotCounted > 0 && (
        <Alert>
          <AlertDescription>
            {formatCount(r.subscriptionsNotCounted)} paid-up {r.subscriptionsNotCounted === 1 ? "subscription has" : "subscriptions have"} no known price in {r.currency} yet, so
            {r.subscriptionsNotCounted === 1 ? " it is" : " they are"} not in the monthly figures. The price is filled in at the subscription&apos;s next update from Stripe.
          </AlertDescription>
        </Alert>
      )}
      {r.paymentsInOtherCurrency > 0 && (
        <Alert>
          <AlertDescription>
            {formatCount(r.paymentsInOtherCurrency)} {r.paymentsInOtherCurrency === 1 ? "payment in this range is" : "payments in this range are"} in another currency and not in the totals below.
          </AlertDescription>
        </Alert>
      )}

      <section aria-label="In this range" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Net revenue" value={money(c.net)} icon={Banknote} hint={<Delta current={c.net} previous={p?.net} />} />
        <StatCard label="Collected" value={money(c.gross)} icon={ReceiptText} hint={<Delta current={c.gross} previous={p?.gross} />} />
        <StatCard label="Refunded" value={money(c.refunded)} icon={Undo2} hint={<Delta current={c.refunded} previous={p?.refunded} badWhenUp />} tone={c.refunded > 0 ? "warn" : "default"} />
        <StatCard
          label="Payments"
          value={formatCount(c.payments)}
          hint={c.failedPayments > 0 ? `${formatCount(c.failedPayments)} failed` : <Delta current={c.payments} previous={p?.payments} />}
          tone={c.failedPayments > 0 ? "warn" : "default"}
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Revenue per day</CardTitle>
          <CardDescription>Money collected from invoices when they were paid, and refunds on the day they were made. Counted from when the payment ledger began.</CardDescription>
        </CardHeader>
        <CardContent>
          <RevenueChart days={r.days} previousDays={r.previousDays} currency={r.currency} />
        </CardContent>
      </Card>

      <section aria-label="Subscriptions now" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Monthly recurring revenue" value={money(r.monthlyRecurringRevenue)} hint="Paid-up subscriptions' prices, each spread over a month" />
        <StatCard label="After cancellations" value={money(r.mrrAfterEndings)} hint="Without the ones set to end this period" />
        <StatCard label="Active" value={formatCount(r.active)} hint="Paying and renewing" />
        <StatCard label="Ending" value={formatCount(r.endingAtPeriodEnd)} hint="Cancelled, still Pro until the period ends" />
        <StatCard label="Payment failed" value={formatCount(r.pastDue)} hint="Stripe is retrying the card" tone={r.pastDue > 0 ? "warn" : "default"} />
        <StatCard label="Cancelled, last 30 days" value={formatCount(r.canceledLast30Days)} />
      </section>

      <Card className="py-0">
        <CardHeader className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Payments</CardTitle>
              <CardDescription>The latest invoices, newest first, whatever the range above.</CardDescription>
            </div>
            <Button variant="outline" size="sm" nativeButton={false} render={<a href={stripe("payments")} target="_blank" rel="noreferrer" />}>
              Open in Stripe
              <ExternalLink data-icon="inline-end" />
            </Button>
          </div>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">Refunded</TableHead>
              <TableHead>Invoice</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {r.recentPayments.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  No payments yet. They appear here as Stripe reports them.
                </TableCell>
              </TableRow>
            )}
            {r.recentPayments.map((pay) => (
              <TableRow key={pay.invoiceId}>
                <TableCell className="whitespace-nowrap">{formatDateTime(pay.at)}</TableCell>
                <TableCell>{pay.email ?? "—"}</TableCell>
                <TableCell><PaymentBadge payment={pay} /></TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(pay.amount, pay.currency)}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{pay.refunded > 0 ? formatMoney(pay.refunded, pay.currency) : "—"}</TableCell>
                <TableCell>
                  <a href={stripe(`invoices/${pay.invoiceId}`)} target="_blank" rel="noreferrer" className="font-mono text-xs text-muted-foreground hover:underline">
                    {pay.invoiceId}
                  </a>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Card className="py-0">
        <CardHeader className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Subscriptions</CardTitle>
              <CardDescription>Most recently changed first, with the price Stripe charges for each.</CardDescription>
            </div>
            <Button variant="outline" size="sm" nativeButton={false} render={<a href={stripe("subscriptions")} target="_blank" rel="noreferrer" />}>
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
              <TableHead>Price</TableHead>
              <TableHead>Next payment or end</TableHead>
              <TableHead>Last change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {r.subscriptions.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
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
                <TableCell className="whitespace-nowrap">{s.price ? formatSubscriptionPrice(s.price) : <span className="text-muted-foreground">Not known yet</span>}</TableCell>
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
