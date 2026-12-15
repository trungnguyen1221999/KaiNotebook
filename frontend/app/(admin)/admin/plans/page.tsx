import type { Metadata } from "next";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount, formatMoney } from "@/lib/admin/format";
import { getAdminSettings } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Plans · Admin · Kai NoteBook" };

const limit = (n: number | null) => (n === null ? "Unlimited" : formatCount(n));

export default async function AdminPlansPage() {
  const s = await getAdminSettings();
  const { free, paid } = s.plans;

  return (
    <>
      <p className="text-sm text-muted-foreground">
        These numbers are read-only here. They are set in the backend&apos;s <span className="font-mono">appsettings.json</span> (sections <span className="font-mono">Plans</span> and <span className="font-mono">Scheduler</span>) and take
        effect when the API restarts. See <span className="font-mono">docs/configuration.md</span>.
      </p>

      <Card className="py-0">
        <CardHeader className="pt-4">
          <CardTitle>Plans</CardTitle>
          <CardDescription>
            Pro costs {formatMoney(s.plans.paidPrice, s.plans.currency)} a month. Allowances start over on each account&apos;s monthly anniversary.
          </CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Limit</TableHead>
              <TableHead>Free</TableHead>
              <TableHead>Pro</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="font-medium">Notebooks</TableCell>
              <TableCell>{limit(free.notebooks)}</TableCell>
              <TableCell>{limit(paid.notebooks)}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-medium">AI uses per month</TableCell>
              <TableCell>{limit(free.aiUsesPerMonth)}</TableCell>
              <TableCell>{limit(paid.aiUsesPerMonth)}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-medium">Scheduled task runs per month</TableCell>
              <TableCell>{limit(free.taskRunsPerMonth)}</TableCell>
              <TableCell>{limit(paid.taskRunsPerMonth)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Scheduled tasks and payments</CardTitle>
          <CardDescription>How tasks run, and what happens after a failed payment</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
            <Setting label="Shortest gap between runs" value={`${s.taskMinIntervalMinutes} minutes`} />
            <Setting label="Longest a run may take" value={`${s.taskRunBudgetMinutes} minutes`} />
            <Setting label="Most tasks one account may have" value={formatCount(s.maxTasksPerUser)} />
            <Setting label="Runs at the same time" value={formatCount(s.maxParallelRuns)} />
            <Setting label="Scheduler checks for due tasks every" value={`${s.schedulerTickSeconds} seconds`} />
            <Setting label="Pro after a failed payment" value={`${s.pastDueGraceDays} days of grace`} />
          </dl>
        </CardContent>
      </Card>
    </>
  );
}

function Setting({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
