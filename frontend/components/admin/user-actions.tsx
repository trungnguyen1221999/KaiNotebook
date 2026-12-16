"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gift, ShieldCheck, ShieldOff, Trash2, TriangleAlert } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { changeRole, deleteUser, grantPro, revokePro } from "@/lib/admin/actions";
import { formatDate } from "@/lib/admin/format";
import type { AdminUser } from "@/lib/admin/types";
import { DEMO_DISABLED, useIsDemo } from "@/components/admin/demo-context";

const DAYS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
];

type Outcome = { ok: true } | { ok: false; error: string };

/** What an admin can do to this user. The backend checks every one (and refuses the ones that aren't allowed); the buttons are disabled where that is already known. */
export function UserActions({ user, isSelf }: { user: AdminUser; isSelf: boolean }) {
  const router = useRouter();
  const demo = useIsDemo();
  const [pending, start] = useTransition();
  const [days, setDays] = useState(30);

  const isGoogle = user.accountType === "Google";
  const isAdmin = user.role === "Admin";

  /** Runs an action, says how it went and refreshes the page. */
  const run = (action: () => Promise<Outcome>, done: string) =>
    start(async () => {
      const result = await action().catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
      if (!result.ok) return void toast.add({ title: "Couldn't do that", description: result.error, type: "error" });
      toast.add({ title: done, type: "success" });
      router.refresh();
    });

  if (demo) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Actions</CardTitle>
          <CardDescription>Giving Pro, changing the admin role and deleting an account change real people&apos;s accounts. {DEMO_DISABLED}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Actions</CardTitle>
        <CardDescription>Each one is written to the audit log with your name.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section aria-label="Pro plan" className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <Gift className="size-4 text-muted-foreground" aria-hidden />
            Pro plan
          </h3>
          {user.complimentaryProUntil ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">Given by an admin until {formatDate(user.complimentaryProUntil)}.</p>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => revokePro(user.id), "Pro taken back")}>
                Take back
              </Button>
            </div>
          ) : !isGoogle ? (
            <p className="text-sm text-muted-foreground">Only a Google account can have Pro.</p>
          ) : isAdmin ? (
            <p className="text-sm text-muted-foreground">Admins already have Pro.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <NativeSelect size="sm" aria-label="How long" value={days} disabled={pending} onChange={(e) => setDays(Number(e.target.value))}>
                {DAYS.map((d) => (
                  <NativeSelectOption key={d.days} value={d.days}>
                    {d.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => grantPro(user.id, days), "Pro given")}>
                Give Pro for free
              </Button>
              <span className="text-xs text-muted-foreground">They are told, and it ends by itself.</span>
            </div>
          )}
        </section>

        <section aria-label="Admin role" className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            {isAdmin ? <ShieldCheck className="size-4 text-muted-foreground" aria-hidden /> : <ShieldOff className="size-4 text-muted-foreground" aria-hidden />}
            Admin role
          </h3>
          {isSelf ? (
            <p className="text-sm text-muted-foreground">This is you. You can&apos;t change your own role.</p>
          ) : isAdmin && user.adminFromList ? (
            <p className="text-sm text-muted-foreground">An admin because the address is on the Admin:Emails list. Take it off the list to remove the role.</p>
          ) : isAdmin ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">Made an admin by an admin.</p>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => changeRole(user.id, "Member"), "Admin role removed")}>
                Remove admin role
              </Button>
            </div>
          ) : !isGoogle ? (
            <p className="text-sm text-muted-foreground">Only a Google account can be an admin.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">A member. Admins can see everyone&apos;s counts and account details (never notebooks) and change settings.</p>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => changeRole(user.id, "Admin"), "Made an admin")}>
                Make admin
              </Button>
            </div>
          )}
        </section>

        <section aria-label="Delete account" className="space-y-2 border-t pt-4">
          <h3 className="flex items-center gap-2 text-sm font-medium text-destructive">
            <Trash2 className="size-4" aria-hidden />
            Delete account
          </h3>
          {isSelf ? (
            <p className="text-sm text-muted-foreground">This is you. Delete your own account in Settings.</p>
          ) : isAdmin ? (
            <p className="text-sm text-muted-foreground">Remove the admin role first.</p>
          ) : (
            <DeleteUserButton user={user} />
          )}
        </section>
      </CardContent>
    </Card>
  );
}

/** Deletes the account for good, after the admin types the account's email (or "delete" for a guest). */
function DeleteUserButton({ user }: { user: AdminUser }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const word = user.email ?? "delete";

  const handleOpenChange = (next: boolean) => {
    if (pending) return;
    setOpen(next);
    if (!next) {
      setTyped("");
      setError(null);
    }
  };

  const onDelete = () => {
    setError(null);
    start(async () => {
      const result = await deleteUser(user.id).catch(() => ({ ok: false as const, error: "Couldn't delete the account. Please try again." }));
      if (!result.ok) return setError(result.error);
      toast.add({ title: "Account deleted", type: "success" });
      router.replace("/admin/users");
    });
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive">
        <Trash2 data-icon="inline-start" />
        Delete this account
      </Button>
      <AlertDialog open={open} onOpenChange={handleOpenChange}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <Trash2 />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete {user.email ?? "this guest"}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes their notebooks and files, their scheduled tasks and their access to shared notebooks, and ends a subscription at Stripe first. It can&apos;t be undone. Only the account&apos;s id is kept in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <label htmlFor="delete-user-confirm" className="text-sm">
              Type <span className="font-semibold">{word}</span> to confirm.
            </label>
            <Input id="delete-user-confirm" value={typed} autoComplete="off" disabled={pending} onChange={(e) => setTyped(e.target.value)} />
          </div>

          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button
              disabled={pending || typed.trim().toLowerCase() !== word.toLowerCase()}
              onClick={onDelete}
              className="bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30"
            >
              {pending && <Spinner data-icon="inline-start" />}
              {pending ? "Deleting…" : "Delete everything"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
