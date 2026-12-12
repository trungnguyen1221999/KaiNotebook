"use client";

import { useCallback, useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  Globe02Icon,
  Link01Icon,
  SquareLock02Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { GoogleButton } from "@/components/auth/google-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { getShareSettings, setLinkAccess, shareNotebook, updateSharePerson } from "@/lib/notebooks/share-actions";
import { ROLE_LABELS, type LinkAccess, type NotebookRole, type ShareRole, type ShareSettings } from "@/lib/notebooks/sharing";
import { cn } from "@/lib/utils";

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const splitEmails = (s: string) => s.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notebookId: string;
  title: string;
  role: NotebookRole;
  /** False for guests (no email): sharing is replaced by a Google sign-in prompt. */
  canInvite: boolean;
};

/** Share a notebook: invite people by email, set link access, copy the link. */
export function ShareDialog({ open, onOpenChange, notebookId, title, role, canInvite }: Props) {
  const isOwner = role === "owner";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">Share “{title}”</DialogTitle>
          <DialogDescription>
            {!isOwner
              ? `You can ${role === "edit" ? "view and edit" : "view"} this notebook. Only its owner can change who has access.`
              : canInvite
                ? "Invite people by email or share the link. Choose whether they can only view or also edit."
                : "Share this notebook with other people."}
          </DialogDescription>
        </DialogHeader>

        {isOwner && open && (canInvite ? <OwnerPanel notebookId={notebookId} /> : <GuestSharePrompt notebookId={notebookId} />)}

        <DialogFooter className="items-center sm:justify-between">
          {canInvite || !isOwner ? <CopyLinkButton notebookId={notebookId} /> : <span />}
          <Button size="lg" onClick={() => onOpenChange(false)} className="px-4">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Owner controls                                                             */
/* -------------------------------------------------------------------------- */

function OwnerPanel({ notebookId }: { notebookId: string }) {
  const [settings, setSettings] = useState<ShareSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await getShareSettings(notebookId);
    if (result.ok) {
      setSettings(result.settings);
      setLoadError(null);
    } else setLoadError(result.error);
  }, [notebookId]);

  useEffect(() => {
    let live = true;
    getShareSettings(notebookId).then((result) => {
      if (!live) return;
      if (result.ok) setSettings(result.settings);
      else setLoadError(result.error);
    });
    return () => {
      live = false;
    };
  }, [notebookId]);

  if (loadError) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
        {loadError}
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setLoadError(null);
            void load();
          }}
        >
          Retry
        </Button>
      </div>
    );
  }

  return (
    <>
      <InviteForm notebookId={notebookId} disabled={!settings} onInvited={load} />      {settings ? <AccessList notebookId={notebookId} settings={settings} onChange={setSettings} /> : <AccessSkeleton />}
    </>
  );
}

/** Guests have no email, so they can't share at all; signing in with Google upgrades the same account, keeping this notebook. */
function GuestSharePrompt({ notebookId }: { notebookId: string }) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <p className="text-sm font-medium">Sign in with Google to share</p>
        <p className="text-xs text-muted-foreground">Sharing needs an account.</p>
      </div>
      <GoogleButton next={`/notebooks/${notebookId}`} />
    </div>
  );
}

function InviteForm({ notebookId, disabled, onInvited }: { notebookId: string; disabled: boolean; onInvited: () => Promise<void> }) {
  const [value, setValue] = useState("");
  const [role, setRole] = useState<ShareRole>("view");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notify, setNotify] = useState(true);
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const emails = splitEmails(value);
    if (!emails.length) return setError("Enter an email address.");
    const bad = emails.find((em) => !EMAIL.test(em));
    if (bad) return setError(`“${bad}” isn't a valid email address.`);

    setBusy(true);
    setError(null);
    const result = await shareNotebook({ notebookId, emails, role, notify, message: notify ? message : undefined });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setValue("");
    setMessage("");
    await onInvited();
    const title = result.added === 1 ? `Shared with ${emails[0]}` : `Shared with ${result.added} people`;
    toast.add({ title, description: inviteDescription(notify, role) });
  }

  const composing = value.trim().length > 0;

  return (
    <form onSubmit={submit} className="space-y-1.5">
      <label htmlFor="share-emails" className="text-xs font-medium text-muted-foreground">
        Invite people
      </label>
      <div
        className={cn(
          "flex items-center gap-1 rounded-lg border bg-transparent p-1 pl-2.5 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
          error && "border-destructive focus-within:ring-destructive/20",
        )}
      >
        <input
          id="share-emails"
          type="text"
          inputMode="email"
          autoComplete="off"
          placeholder="name@example.com, …"
          value={value}
          disabled={disabled || busy}
          aria-invalid={!!error}
          aria-describedby={error ? "share-error" : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
          className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />
        <RolePicker value={role} onChange={setRole} disabled={disabled || busy} />
        <Button type="submit" size="sm" disabled={disabled || busy || !value.trim()} className="min-w-16">
          {busy ? <Spinner className="size-3.5" /> : "Invite"}
        </Button>
      </div>
      {error && (
        <p id="share-error" role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {composing && (
        <div className="space-y-2 pt-1 animate-in fade-in-0 slide-in-from-top-1">
          <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none">
            <Checkbox checked={notify} onCheckedChange={(c) => setNotify(c === true)} disabled={busy} />
            Notify people by email
          </label>
          {notify && (
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
              rows={2}
              disabled={busy}
              aria-label="Message"
              placeholder="Add a message (optional)"
              className="block w-full resize-none rounded-lg border bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30"
            />
          )}
        </div>
      )}
    </form>
  );
}

function inviteDescription(notify: boolean, role: ShareRole) {
  const access = `They ${role === "edit" ? "can edit" : "can view"} it once signed in with that email.`;
  return notify ? `We're emailing them a link. ${access}` : access;
}

function AccessList({
  notebookId,
  settings,
  onChange,
}: {
  notebookId: string;
  settings: ShareSettings;
  onChange: (s: ShareSettings) => void;
}) {
  async function changePerson(email: string, role: ShareRole | "remove") {
    const previous = settings;
    onChange({
      ...settings,
      people: role === "remove" ? settings.people.filter((p) => p.email !== email) : settings.people.map((p) => (p.email === email ? { ...p, role } : p)),
    });
    const result = await updateSharePerson({ notebookId, email, role });
    if (!result.ok) {
      onChange(previous);
      toast.add({ title: "Couldn't update access", description: result.error, type: "error" });
    }
  }

  async function changeLink(access: LinkAccess) {
    const previous = settings;
    onChange({ ...settings, linkAccess: access });
    const result = await setLinkAccess({ notebookId, access });
    if (!result.ok) {
      onChange(previous);
      toast.add({ title: "Couldn't change link access", description: result.error, type: "error" });
    }
  }

  const { owner, people, linkAccess } = settings;

  return (
    <>
      <section className="space-y-1.5">
        <h3 className="text-xs font-medium text-muted-foreground">People with access</h3>
        <ul className="-mx-2 max-h-56 overflow-y-auto">
          <PersonRow name={owner.name} email={owner.email} image={owner.image} you>
            <span className="px-2 text-xs text-muted-foreground">Owner</span>
          </PersonRow>
          {people.map((p) => (
            <PersonRow key={p.email} name={p.name} email={p.email} image={p.image}>
              <RolePicker value={p.role} onChange={(r) => void changePerson(p.email, r)} onRemove={() => void changePerson(p.email, "remove")} />
            </PersonRow>
          ))}
        </ul>
      </section>

      <section className="space-y-1.5">
        <h3 className="text-xs font-medium text-muted-foreground">General access</h3>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-full",
              linkAccess === "restricted" ? "bg-muted text-muted-foreground" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
            )}
          >
            <HugeiconsIcon icon={linkAccess === "restricted" ? SquareLock02Icon : Globe02Icon} size={16} strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <DropdownMenu>
              <DropdownMenuTrigger className="-ml-1.5 flex h-7 items-center gap-1 rounded-md px-1.5 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted">
                {linkAccess === "restricted" ? "Restricted" : "Anyone with the link"}
                <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={2} className="text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6} className="w-56">
                <DropdownMenuRadioGroup
                  value={linkAccess === "restricted" ? "restricted" : "anyone"}
                  onValueChange={(v) => void changeLink(v === "restricted" ? "restricted" : linkAccess === "restricted" ? "view" : linkAccess)}
                >
                  <DropdownMenuRadioItem value="restricted">Restricted</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="anyone">Anyone with the link</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <p className="truncate text-xs text-muted-foreground">
              {linkAccess === "restricted"
                ? "Only people added above can open it"
                : `Anyone signed in with the link ${linkAccess === "edit" ? "can edit" : "can view"}`}
            </p>
          </div>
          {linkAccess !== "restricted" && <RolePicker value={linkAccess} onChange={(r) => void changeLink(r)} />}
        </div>
      </section>
    </>
  );
}

function PersonRow({
  name,
  email,
  image,
  you,
  children,
}: {
  name: string | null;
  email: string;
  image: string | null;
  you?: boolean;
  children: React.ReactNode;
}) {
  const label = name?.trim() || email;
  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-1.5">
      <Avatar>
        {image && <AvatarImage src={image} alt="" />}
        <AvatarFallback className="bg-brand-accent/10 text-xs font-medium text-brand-accent uppercase">
          {label.slice(0, 1)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {label}
          {you && <span className="font-normal text-muted-foreground"> (you)</span>}
        </p>
        {name?.trim() ? <p className="truncate text-xs text-muted-foreground">{email}</p> : !you && <p className="text-xs text-muted-foreground">Invited</p>}
      </div>
      {children}
    </li>
  );
}

function RolePicker({
  value,
  onChange,
  onRemove,
  disabled,
}: {
  value: ShareRole;
  onChange: (role: ShareRole) => void;
  onRemove?: () => void;
  disabled?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        className="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 data-popup-open:bg-muted data-popup-open:text-foreground"
      >
        {ROLE_LABELS[value]}
        <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-60">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as ShareRole)}>
          <DropdownMenuRadioItem value="view">
            <span className="flex flex-col">
              Can view
              <span className="text-xs text-muted-foreground">Read only, can export</span>
            </span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="edit">
            <span className="flex flex-col">
              Can edit
              <span className="text-xs text-muted-foreground">Add pages, write and use the AI agent</span>
            </span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        {onRemove && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onRemove}>
              Remove access
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AccessSkeleton() {
  return (
    <div className="space-y-4" aria-busy aria-label="Loading sharing settings">
      {[0, 1].map((i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3 w-28" />
          <div className="flex items-center gap-3">
            <Skeleton className="size-8 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Copy link                                                                  */
/* -------------------------------------------------------------------------- */

function CopyLinkButton({ notebookId }: { notebookId: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    const url = `${window.location.origin}/notebooks/${notebookId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      toast.add({ title: "Couldn't copy the link", description: url, type: "error" });
    }
  }

  return (
    <Button variant="outline" size="lg" onClick={copy} className="px-3">
      <HugeiconsIcon icon={copied ? Tick02Icon : Link01Icon} size={16} strokeWidth={2} data-icon="inline-start" className={cn(copied && "text-emerald-600")} />
      {copied ? "Link copied" : "Copy link"}
    </Button>
  );
}
