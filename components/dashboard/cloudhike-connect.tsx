"use client";

import { Suspense, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BookOpenText,
  CalendarClock,
  CircleAlert,
  Cloud,
  Database,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Unplug,
  Wallet,
  type LucideIcon,
} from "lucide-react";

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
import { BrandIcon } from "@/components/ui/brand-icon";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import {
  disconnectBackend,
  enableBackendEmail,
  getBackendStatus,
  getMoveStatus,
  moveMyData,
  removeBrowserbase,
  saveBrowserbase,
  setupMyBackend,
} from "@/lib/backend/actions";
import {
  BROWSERBASE_KEYS_URL,
  EMAIL_POLICY_URL,
  MOVE_NEEDS,
  type BackendStatus,
  type DataLocation,
  type BackendSummary,
  type ServiceKey,
  type ServiceState,
  type ServiceStatus,
} from "@/lib/backend/types";
import { cn } from "@/lib/utils";

const CONNECT_URL = "/api/cloudhike/connect";

const RESULT_TOASTS: Record<string, { title: string; description?: string; type?: "error" | "warning" }> = {
  connected: { title: "Connected to CloudHike", description: "Your backend is being set up." },
  cancelled: { title: "Connection cancelled", description: "Nothing was changed.", type: "warning" },
  error: { title: "Couldn't connect to CloudHike", description: "Please try again.", type: "error" },
  "not-configured": { title: "CloudHike Connect isn't set up on this server", type: "error" },
};

/* -------------------------------------------------------------------------- */
/* Header button                                                              */
/* -------------------------------------------------------------------------- */

/** "Connect to CloudHike" in the dashboard header; opens the setup and status dialog. */
export function CloudHikeConnectButton({ summary }: { summary: BackendSummary }) {
  const [open, setOpen] = useState(false);

  const connected = summary.connected;
  return (
    <>
      <Suspense fallback={null}>
        <RedirectResult onOpen={setOpen} />
      </Suspense>
      {connected ? (
        <Button
          variant="outline"
          size="lg"
          onClick={() => setOpen(true)}
          className="rounded-xl px-3"
          aria-label="Your CloudHike backend"
        >
          <span className="relative">
            <Cloud data-icon="inline-start" className="text-brand-accent" />
            <span
              className={cn(
                "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-background",
                summary.dataOnBackend ? "bg-emerald-500" : "bg-amber-500",
              )}
            />
          </span>
          <span className="hidden lg:inline">Your backend</span>
        </Button>
      ) : (
        <>
          {/* The official badge; opens the dialog with the benefits first. */}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="hidden shrink-0 rounded-[10px] outline-none transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50 sm:block"
          >
            <ConnectBadge theme="light" className="h-9 w-auto" />
          </button>
          {/* Too wide for phones: a compact icon button there. */}
          <Button variant="outline" size="icon-lg" onClick={() => setOpen(true)} className="rounded-xl sm:hidden" aria-label="Connect with CloudHike">
            <Cloud className="text-brand-accent" />
          </Button>
        </>
      )}
      <ConnectDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Coming back from CloudHike (`?cloudhike=…`): say how it went, show the status, tidy the URL. */
function RedirectResult({ onOpen }: { onOpen: (open: boolean) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const result = params.get("cloudhike");

  useEffect(() => {
    if (!result) return;
    const t = RESULT_TOASTS[result];
    if (t) toast.add(t);
    if (result === "connected" || result === "error") onOpen(true);
    const next = new URLSearchParams(params);
    next.delete("cloudhike");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [result, params, pathname, router, onOpen]);

  return null;
}

/* -------------------------------------------------------------------------- */
/* Dialog                                                                     */
/* -------------------------------------------------------------------------- */

export function ConnectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const next = await getBackendStatus();
      if (n === seq.current) setStatus(next);
    } catch {
      if (n === seq.current) toast.add({ title: "Couldn't load your backend status", type: "error" });
    }
  }, []);

  /** A refresh the user asked for (or after a change), with a visible spinner. */
  const reload = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  // Fresh status each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [open, load]);

  // Poll while CloudHike is still bringing services up…
  // …and while notebooks are about to move.
  const moving = !!status && "data" in status && status.data.location === "moving";
  const busy =
    !!status &&
    "services" in status &&
    !moving &&
    (status.services.some((s) => s.state === "provisioning") ||
      (status.data.location === "platform" && MOVE_NEEDS.every((k) => status.services.find((s) => s.key === k)?.state === "ready")));
  useEffect(() => {
    if (!open || !busy) return;
    const id = setInterval(() => void load(), 3_000);
    return () => clearInterval(id);
  }, [open, busy, load]);

  // While moving, follow just the move's progress (a quick database read), then reload everything once it's done.
  useEffect(() => {
    if (!open || !moving) return;
    const id = setInterval(async () => {
      const next = await getMoveStatus().catch(() => null);
      if (!next) return;
      if (next.location !== "moving") return void load();
      setStatus((prev) => (prev && "data" in prev ? { ...prev, data: next } : prev));
    }, 1_500);
    return () => clearInterval(id);
  }, [open, moving, load]);

  const connected = status?.configured && status.connected;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] gap-5 overflow-y-auto sm:max-w-lg">
        {!status ? (
          <LoadingState />
        ) : connected ? (
          <ConnectedView status={status} refreshing={refreshing} reload={reload} onClose={() => onOpenChange(false)} />
        ) : (
          <IntroView status={status} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LoadingState() {
  return (
    <div className="space-y-4 py-2" aria-busy>
      <DialogTitle className="sr-only">CloudHike</DialogTitle>
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <div className="grid gap-2 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    </div>
  );
}

function BrandMark() {
  return (
    <BrandIcon className="size-10 shrink-0 rounded-xl shadow-md shadow-brand/25">
      <Cloud className="size-5" />
    </BrandIcon>
  );
}

/* ----------------------------- Not connected ------------------------------ */

const BENEFITS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Wallet, title: "No platform fees", text: "Pay CloudHike directly for what you use. Nothing marked up." },
  { icon: ShieldCheck, title: "Your keys, your workspace", text: "Services and secrets live in your own CloudHike project." },
  { icon: Sparkles, title: "Your own AI", text: "The agent runs on your AI key, with models from every major provider." },
  { icon: CalendarClock, title: "Database, storage & jobs", text: "Postgres, file storage and background jobs, set up for you." },
];

const STEPS = ["Sign in to CloudHike and click Allow", "We create a project and deploy your services", "Add optional extras, like the cloud browser"];

function IntroView({ status }: { status: BackendStatus }) {
  const configured = status.configured;
  const revoked = status.configured && !status.connected && status.revoked;

  return (
    <>
      <DialogHeader className="flex-row items-start gap-3 pr-8">
        <BrandMark />
        <div className="space-y-1">
          <DialogTitle className="text-base">Run your notebooks on your own backend</DialogTitle>
          <DialogDescription>
            Connect your CloudHike.dev workspace and we’ll set up a private backend for you in about a minute.
          </DialogDescription>
        </div>
      </DialogHeader>

      {revoked && (
        <Notice tone="warning">Access to your CloudHike workspace was removed. Connect again to keep using your backend.</Notice>
      )}
      {!configured && (
        <Notice tone="warning">
          CloudHike Connect isn’t set up on this server yet. An admin needs to add CLOUDHIKE_CLIENT_ID and CLOUDHIKE_CLIENT_SECRET.
        </Notice>
      )}

      <ul className="grid gap-2 sm:grid-cols-2">
        {BENEFITS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-3 rounded-xl bg-muted/40 p-3 ring-1 ring-border">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background ring-1 ring-border">
              <Icon className="size-4 text-brand-accent" />
            </span>
            <span className="space-y-0.5">
              <span className="block text-sm font-medium">{title}</span>
              <span className="block text-xs text-muted-foreground">{text}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="space-y-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">How it works</p>
        <ol className="space-y-2">
          {STEPS.map((step, i) => (
            <li key={step} className="flex items-center gap-3 text-sm">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-accent/10 text-xs font-semibold text-brand-accent tabular-nums">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>

      <DialogFooter className="items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">Free to start · disconnect any time</p>
        {configured ? (
          // Goes through our route, which adds a fresh `state` and redirects to cloudhike.dev/connect.
          <a
            href={CONNECT_URL}
            className="shrink-0 rounded-[10px] outline-none transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ConnectBadge />
          </a>
        ) : (
          <span aria-disabled className="shrink-0 cursor-not-allowed opacity-50">
            <ConnectBadge />
          </span>
        )}
      </DialogFooter>
    </>
  );
}

/* ------------------------------- Connected -------------------------------- */

const SERVICE_INFO: Record<ServiceKey, { icon: LucideIcon; label: string; use: string }> = {
  ai: { icon: Sparkles, label: "AI models", use: "Powers the notebook and dashboard agents" },
  postgres: { icon: Database, label: "Database", use: "Postgres in your workspace" },
  storage: { icon: HardDrive, label: "File storage", use: "A private bucket for files and uploads" },
  jobs: { icon: CalendarClock, label: "Background jobs", use: "Runs scheduled tasks" },
  email: { icon: Mail, label: "Email", use: "Share invites and notifications" },
  browser: { icon: Globe, label: "Cloud browser", use: "Lets the agent browse the web (Browserbase)" },
};

type ConnectedStatus = Extract<BackendStatus, { connected: true }>;

function ConnectedView({
  status,
  refreshing,
  reload,
  onClose,
}: {
  status: ConnectedStatus;
  refreshing: boolean;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  const [pending, start] = useTransition();
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const { project, services, data } = status;

  const counted = services.filter((s) => s.key !== "email" && s.key !== "browser");
  const ready = counted.filter((s) => s.state === "ready").length;
  const missing = services.some((s) => s.state === "not_deployed" || s.state === "failed");
  const canMove = MOVE_NEEDS.every((k) => services.find((s) => s.key === k)?.state === "ready");

  const setup = () =>
    start(async () => {
      const result = await setupMyBackend();
      if (!result.ok) toast.add({ title: "Setup didn’t finish", description: result.error, type: "error" });
      await reload();
    });

  const move = useCallback(async () => {
    const result = await moveMyData();
    if (!result.ok) toast.add({ title: "Couldn’t start moving your notebooks", description: result.error, type: "error" });
    await reload();
  }, [reload]);

  // Move existing notebooks over by themselves as soon as the backend can hold them.
  const autoMoved = useRef(false);
  useEffect(() => {
    if (!canMove || data.location !== "platform") return;
    // Mark it started only when it really starts: Strict Mode runs effects twice and cancels the first timer.
    const t = setTimeout(() => {
      if (autoMoved.current) return;
      autoMoved.current = true;
      void move();
    }, 0);
    return () => clearTimeout(t);
  }, [canMove, data.location, move]);

  return (
    <>
      <DialogHeader className="flex-row items-start gap-3 pr-8">
        <BrandMark />
        <div className="min-w-0 space-y-1">
          <DialogTitle className="text-base">Your backend</DialogTitle>
          <DialogDescription className="truncate">
            {project ? (
              <>
                Running on CloudHike in <span className="font-medium text-foreground">{project.name}</span>
              </>
            ) : (
              "Connected to CloudHike. One more step to finish."
            )}
          </DialogDescription>
        </div>
      </DialogHeader>

      {status.error && <Notice tone="error">{status.error}</Notice>}
      {status.needsReconnect && (
        <a href={CONNECT_URL} className="justify-self-start rounded-[10px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <ConnectBadge theme="light" className="h-9 w-auto" />
        </a>
      )}

      {!project ? (
        <div className="space-y-3 rounded-xl bg-muted/40 p-4 ring-1 ring-border">
          <p className="text-sm">
            We’ll create an <span className="font-medium">Kai NoteBook</span> project in your workspace with a database, file
            storage, background jobs and AI, then move your notebooks there.
          </p>
          <Button size="lg" onClick={setup} disabled={pending} className="px-4">
            {pending ? <Spinner data-icon="inline-start" /> : <Cloud data-icon="inline-start" />}
            {pending ? "Setting up…" : "Set up my backend"}
          </Button>
        </div>
      ) : (
        <>
          <DataCard location={data.location} progress={data.progress} error={data.error} canMove={canMove} onRetry={() => void move()} />
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>
                {ready} of {counted.length} core services ready
              </span>
              <button
                type="button"
                onClick={() => void reload()}
                disabled={refreshing}
                className="flex items-center gap-1 rounded-md px-1.5 py-0.5 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
              >
                <RefreshCw className={cn("size-3", refreshing && "animate-spin")} />
                Refresh
              </button>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-500"
                style={{ width: `${counted.length ? (ready / counted.length) * 100 : 0}%` }}
              />
            </div>
          </div>
        </>
      )}

      <ul className="divide-y rounded-xl ring-1 ring-border">
        {services.map((s) => (
          <ServiceRow key={s.key} service={s} reload={reload} />
        ))}
      </ul>

      {project && missing && (
        <Button variant="outline" onClick={setup} disabled={pending} className="justify-self-start">
          {pending ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
          Deploy missing services
        </Button>
      )}

      <DialogFooter className="items-center sm:justify-between">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setDisconnectOpen(true)}
          disabled={data.location === "moving"}
          className="text-muted-foreground hover:text-destructive"
        >
          <Unplug data-icon="inline-start" />
          Disconnect
        </Button>
        <div className="flex gap-2">
          {project?.dashboardUrl && (
            <Button
              variant="outline"
              size="lg"
              nativeButton={false}
              render={<a href={project.dashboardUrl} target="_blank" rel="noreferrer" />}
            >
              Open CloudHike
              <ExternalLink data-icon="inline-end" />
            </Button>
          )}
          <Button size="lg" className="px-4" onClick={onClose}>
            Done
          </Button>
        </div>
      </DialogFooter>

      <DisconnectDialog
        open={disconnectOpen}
        onOpenChange={setDisconnectOpen}
        dataOnBackend={data.location === "own"}
        dashboardUrl={project?.dashboardUrl ?? null}
        onDone={onClose}
      />
    </>
  );
}

/* ------------------------------ Your notebooks ------------------------------ */

function DataCard({
  location,
  progress,
  error,
  canMove,
  onRetry,
}: {
  location: DataLocation;
  progress: string | null;
  error: string | null;
  canMove: boolean;
  onRetry: () => void;
}) {
  const [retrying, start] = useTransition();
  const tone =
    location === "own"
      ? "bg-emerald-500/[0.06] ring-emerald-500/25"
      : location === "failed"
        ? "bg-destructive/5 ring-destructive/25"
        : "bg-brand-accent/[0.05] ring-brand-accent/20";

  let title: string;
  let text: string;
  if (location === "own") {
    title = "Your notebooks are on your backend";
    text = "Notebooks, pages, files, scheduled tasks and history are stored in your CloudHike project. Everything new goes there too.";
  } else if (location === "moving" || (location === "platform" && canMove)) {
    title = progress ? `${progress}…` : "Moving your notebooks…";
    text = "Moving notebooks, files and scheduled tasks to your backend. Editing pauses for a moment; nothing is lost.";
  } else if (location === "failed") {
    title = "The move didn’t finish";
    text = error || "Your notebooks are still here and nothing was lost. You can try again.";
  } else {
    title = "Your notebooks move here next";
    text = "As soon as your database and storage are ready, your existing notebooks move over automatically. You can close this.";
  }

  return (
    <div className={cn("flex items-start gap-3 rounded-xl p-3 ring-1", tone)}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background ring-1 ring-border">
        {location === "moving" || (location === "platform" && canMove) ? (
          <Spinner className="size-4 text-brand-accent" />
        ) : location === "own" ? (
          <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />
        ) : location === "failed" ? (
          <CircleAlert className="size-4 text-destructive" />
        ) : (
          <BookOpenText className="size-4 text-brand-accent" />
        )}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{text}</p>
        {location === "failed" && (
          <Button size="sm" variant="outline" className="mt-1" disabled={retrying || !canMove} onClick={() => start(async () => onRetry())}>
            {retrying ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------- Disconnect -------------------------------- */

function DisconnectDialog({
  open,
  onOpenChange,
  dataOnBackend,
  dashboardUrl,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dataOnBackend: boolean;
  dashboardUrl: string | null;
  onDone: () => void;
}) {
  const [backedUp, setBackedUp] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const confirmed = !dataOnBackend || (backedUp && typed.trim().toLowerCase() === "disconnect");

  const change = (next: boolean) => {
    if (pending) return;
    if (!next) {
      setBackedUp(false);
      setTyped("");
      setError(null);
    }
    onOpenChange(next);
  };

  const disconnect = () =>
    start(async () => {
      const result = await disconnectBackend({ backedUp, typed });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.add({
        title: "Disconnected from CloudHike",
        description: dataOnBackend ? "Your data stays in your CloudHike project." : undefined,
      });
      change(false);
      onDone();
    });

  return (
    <AlertDialog open={open} onOpenChange={change}>
      <AlertDialogContent className="rounded-2xl sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <TriangleAlert />
          </AlertDialogMedia>
          <AlertDialogTitle>{dataOnBackend ? "You’ll lose everything in this app" : "Disconnect CloudHike?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {dataOnBackend
              ? "Your notebooks, pages, files, scheduled tasks and run history live on your CloudHike backend. After you disconnect, this app can’t reach them: they disappear from here and your schedules stop."
              : "The agent goes back to the platform’s AI and browser. Your CloudHike project isn’t changed."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {dataOnBackend && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-xl bg-amber-500/8 p-3 text-xs ring-1 ring-amber-500/30">
              <p className="font-medium text-amber-900 dark:text-amber-200">Take a backup from CloudHike first</p>
              <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
                <li>Open your project in CloudHike.</li>
                <li>On the Database card, download a backup. Download any files you need from Storage.</li>
              </ol>
              {dashboardUrl && (
                <Button
                  size="sm"
                  variant="outline"
                  nativeButton={false}
                  render={<a href={dashboardUrl} target="_blank" rel="noreferrer" />}
                >
                  <Download data-icon="inline-start" />
                  Open CloudHike to back up
                  <ExternalLink data-icon="inline-end" />
                </Button>
              )}
              <p className="text-muted-foreground">
                Your data isn’t deleted from CloudHike. Reconnecting the same workspace later brings it back, as long as the project
                still exists.
              </p>
            </div>

            <label className="flex items-start gap-2 text-xs">
              <Checkbox checked={backedUp} onCheckedChange={(v) => setBackedUp(v === true)} className="mt-0.5" />
              <span>I’ve taken a backup, and I understand everything leaves this app.</span>
            </label>
            <div className="space-y-1.5">
              <label htmlFor="disconnect-confirm" className="text-xs text-muted-foreground">
                Type <span className="font-mono font-semibold text-foreground">DISCONNECT</span> to confirm
              </label>
              <Input
                id="disconnect-confirm"
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="DISCONNECT"
              />
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            disabled={pending || !confirmed}
            onClick={disconnect}
            className="bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30"
          >
            {pending && <Spinner data-icon="inline-start" />}
            {pending ? "Disconnecting…" : dataOnBackend ? "Disconnect and lose access" : "Disconnect"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* ------------------------------ Service rows ------------------------------ */

const PILL: Record<ServiceState, { label: string; className: string }> = {
  ready: { label: "Ready", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  provisioning: { label: "Setting up", className: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  failed: { label: "Failed", className: "bg-destructive/10 text-destructive" },
  sleeping: { label: "Sleeping", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  paused: { label: "Paused", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  not_deployed: { label: "Not deployed", className: "bg-muted text-muted-foreground" },
  needs_action: { label: "Action needed", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
};

function ServiceRow({ service, reload }: { service: ServiceStatus; reload: () => Promise<void> }) {
  const { icon: Icon, label, use } = SERVICE_INFO[service.key];
  const pill = PILL[service.state];
  const optional = service.key === "email" || service.key === "browser";
  const [expanded, setExpanded] = useState(false);
  const canExpand = service.key === "browser" || (service.key === "email" && service.state === "needs_action");

  return (
    <li className="px-3 py-2.5">
      <div className="flex items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Icon className="size-4 text-muted-foreground" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            {label}
            {optional && <span className="text-[11px] font-normal text-muted-foreground">Optional</span>}
          </p>
          <p className="truncate text-xs text-muted-foreground">{service.detail || use}</p>
        </div>
        {canExpand && (
          <Button size="xs" variant={service.state === "needs_action" ? "secondary" : "ghost"} onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Close" : service.state === "ready" ? "Manage" : "Set up"}
          </Button>
        )}
        <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-2 text-[11px] leading-5 font-medium", pill.className)}>
          {service.state === "provisioning" && <Spinner className="size-3" />}
          {pill.label}
        </span>
      </div>

      {expanded && service.key === "browser" && (
        <BrowserbaseSetup connected={service.state === "ready"} onDone={() => { setExpanded(false); void reload(); }} />
      )}
      {expanded && service.key === "email" && <EmailSetup onDone={() => { setExpanded(false); void reload(); }} />}
    </li>
  );
}

function BrowserbaseSetup({ connected, onDone }: { connected: boolean; onDone: () => void }) {
  const [apiKey, setApiKey] = useState("");
  const [projectId, setProjectId] = useState("");
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const result = await saveBrowserbase({ apiKey, projectId: projectId || undefined });
      if (!result.ok) {
        toast.add({ title: "Couldn't save the key", description: result.error, type: "error" });
        return;
      }
      toast.add({ title: "Cloud browser connected", description: "The agent now browses with your Browserbase account." });
      onDone();
    });

  const remove = () =>
    start(async () => {
      await removeBrowserbase();
      toast.add({ title: "Browserbase key removed" });
      onDone();
    });

  if (connected) {
    return (
      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-muted/40 p-3 text-xs">
        <span className="text-muted-foreground">The agent browses with your Browserbase account.</span>
        <Button size="sm" variant="destructive" onClick={remove} disabled={pending}>
          Remove key
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">
        Browserbase isn’t part of CloudHike, so it needs a key from your own Browserbase account:
      </p>
      <ol className="list-decimal space-y-1 pl-4 text-xs">
        <li>
          Open{" "}
          <a href={BROWSERBASE_KEYS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-brand-accent underline-offset-2 hover:underline">
            Browserbase → Settings
            <ExternalLink className="size-3" />
          </a>{" "}
          (sign up free if you need to)
        </li>
        <li>Copy your API key and paste it below</li>
      </ol>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="relative">
          <KeyRound className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="password"
            autoComplete="off"
            placeholder="bb_live_…"
            aria-label="Browserbase API key"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="pl-8"
          />
        </div>
        <Input
          autoComplete="off"
          placeholder="Project ID (optional)"
          aria-label="Browserbase project ID (optional)"
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">Stored encrypted. Only used by your agent.</span>
          <Button type="submit" size="sm" disabled={pending || apiKey.trim().length < 10}>
            {pending && <Spinner data-icon="inline-start" />}
            {pending ? "Checking…" : "Save key"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function EmailSetup({ onDone }: { onDone: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [pending, start] = useTransition();

  const enable = () =>
    start(async () => {
      const result = await enableBackendEmail(agreed);
      if (!result.ok) {
        toast.add({ title: "Couldn't turn on email", description: result.error, type: "error" });
        return;
      }
      toast.add({ title: "Email is being set up" });
      onDone();
    });

  return (
    <div className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
      <label className="flex items-start gap-2 text-xs">
        <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} className="mt-0.5" />
        <span>
          I’ve read and agree to the{" "}
          <a href={EMAIL_POLICY_URL} target="_blank" rel="noreferrer" className="font-medium text-brand-accent underline-offset-2 hover:underline">
            CloudHike email policy
          </a>
          . Email is sent from my workspace and billed to it.
        </span>
      </label>
      <Button size="sm" onClick={enable} disabled={!agreed || pending}>
        {pending && <Spinner data-icon="inline-start" />}
        Turn on email
      </Button>
    </div>
  );
}

/* --------------------------------- Bits ----------------------------------- */

/** CloudHike's official "Connect with CloudHike" badge. */
function ConnectBadge({ theme = "dark", className }: { theme?: "dark" | "light"; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote SVG badge, served as-is
    <img
      src={`https://cloudhike.dev/badges/connect-with-cloudhike-${theme}.svg`}
      alt="Connect with CloudHike"
      width={220}
      height={40}
      className={cn("block h-10 w-55", className)}
    />
  );
}

function Notice({ tone, children }: { tone: "warning" | "error"; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs",
        tone === "error" ? "bg-destructive/10 text-destructive" : "bg-amber-500/8 text-amber-800 ring-1 ring-amber-500/30 dark:text-amber-200",
      )}
    >
      <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
