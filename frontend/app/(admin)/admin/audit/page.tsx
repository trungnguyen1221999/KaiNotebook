import type { Metadata } from "next";
import Link from "next/link";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/admin/format";
import { getAdminAudit } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Audit log · Admin · Kai NoteBook" };

const ACTIONS: Record<string, string> = {
  "integration.changed": "Changed an integration",
  "payments.synced": "Synced payments from Stripe",
  "user.pro_granted": "Gave Pro",
  "user.pro_revoked": "Took Pro back",
  "user.role_changed": "Changed a role",
  "user.deleted": "Deleted an account",
  "template.created": "Made a template",
  "template.updated": "Changed a template",
  "template.published": "Offered a template",
  "template.unpublished": "Stopped offering a template",
  "template.deleted": "Deleted a template",
};

export default async function AdminAuditPage() {
  const entries = await getAdminAudit();

  return (
    <>
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Audit log</h2>
        <p className="text-sm text-muted-foreground">What admins changed, newest first. Never a key or anyone&apos;s content, and a deleted account is kept only as its id.</p>
      </div>

      <Card className="py-0">
        <CardHeader className="pt-4">
          <CardTitle>Latest {entries.length === 200 ? "200" : entries.length} actions</CardTitle>
          <CardDescription>Written by the backend at the moment each action is done.</CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>On</TableHead>
              <TableHead>Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Nothing has been changed yet.
                </TableCell>
              </TableRow>
            )}
            {entries.map((e, i) => (
              <TableRow key={`${e.at}-${i}`}>
                <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(e.at)}</TableCell>
                <TableCell>{e.actor ?? "—"}</TableCell>
                <TableCell className="font-medium">{ACTIONS[e.action] ?? e.action}</TableCell>
                <TableCell>
                  {e.action.startsWith("user.") && e.action !== "user.deleted" ? (
                    <Link href={`/admin/users/${e.target}`} className="font-mono text-xs hover:underline">
                      {e.target.slice(0, 8)}…
                    </Link>
                  ) : e.action === "user.deleted" ? (
                    <span className="font-mono text-xs">{e.target.slice(0, 8)}…</span>
                  ) : e.action.startsWith("template.") ? (
                    e.action === "template.deleted" ? (
                      <span className="font-mono text-xs">{e.target.slice(0, 8)}…</span>
                    ) : (
                      <Link href={`/admin/templates/${e.target}`} className="font-mono text-xs hover:underline">
                        {e.target.slice(0, 8)}…
                      </Link>
                    )
                  ) : (
                    <span className="text-muted-foreground">{e.target}</span>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">{e.detail ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
