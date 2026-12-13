"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Trash2, TriangleAlert } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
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
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { GUEST_TOKEN_STORAGE_KEY } from "@/lib/auth/constants";
import { deleteAccount } from "@/lib/settings/actions";

export function SignOutButton() {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(() => signOutAction())}>
      {pending ? <Spinner data-icon="inline-start" /> : <LogOut data-icon="inline-start" />}
      Sign out
    </Button>
  );
}

const CONFIRM_WORD = "delete";

/** Deletes the account for good, after the user types a confirmation word. */
export function DeleteAccountButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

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
      const result = await deleteAccount().catch(() => ({ ok: false as const, error: "Couldn't delete your account. Please try again." }));
      if (!result.ok) return setError(result.error);
      // The guest id the deleted account left behind is useless now.
      localStorage.removeItem(GUEST_TOKEN_STORAGE_KEY);
      router.replace("/");
    });
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2 data-icon="inline-start" />
        Delete account
      </Button>
      <AlertDialog open={open} onOpenChange={handleOpenChange}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <Trash2 />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes your notebooks and their files, your scheduled tasks, and your access to notebooks shared with you. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <label htmlFor="delete-confirm" className="text-sm">
              Type <span className="font-semibold">{CONFIRM_WORD}</span> to confirm.
            </label>
            <Input id="delete-confirm" value={typed} autoComplete="off" disabled={pending} onChange={(e) => setTyped(e.target.value)} />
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
              disabled={pending || typed.trim().toLowerCase() !== CONFIRM_WORD}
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
