"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
  CircleIcon,
  Globe02Icon,
  Hold04Icon,
  LockPasswordIcon,
  Maximize01Icon,
  PlayIcon,
} from "@hugeicons/core-free-icons";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import type { AgentPlan, BrowserView } from "@/components/workspace/agent/use-agent-chat";
import { cn } from "@/lib/utils";

export type BrowserControls = {
  /** The open session (the only one that can be controlled). */
  activeId: string | null;
  controlling: boolean;
  onTakeControl: () => void;
  onRelease: () => void;
  onContinue: () => void;
};

const TAKEOVER_TITLES = {
  login: "Sign-in needed",
  captcha: "Verification needed",
  verification: "Verification needed",
  other: "Your help is needed",
} as const;

const hostOf = (url?: string) => {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/* -------------------------------------------------------------------------- */
/* Plan                                                                        */
/* -------------------------------------------------------------------------- */

export function PlanChecklist({ plan, running, finished }: { plan: AgentPlan; running: boolean; finished: boolean }) {
  return (
    <div className="rounded-xl border bg-muted/30 px-3 py-2.5">
      <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Plan</p>
      <ol className="flex flex-col gap-1">
        {plan.steps.map((step, i) => {
          const n = i + 1;
          const done = finished || n < plan.current;
          const active = !finished && n === plan.current;
          return (
            <li key={i} className={cn("flex items-start gap-2 text-xs", !done && !active && "text-muted-foreground")}>
              <span className="mt-px flex size-3.5 shrink-0 items-center justify-center">
                {done ? (
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} size={14} strokeWidth={2} className="text-emerald-600 dark:text-emerald-400" />
                ) : active && running ? (
                  <Spinner className="size-3" />
                ) : (
                  <HugeiconsIcon icon={CircleIcon} size={12} strokeWidth={2} className={active ? "text-brand-accent" : "opacity-50"} />
                )}
              </span>
              <span className={cn(active && "font-medium")}>{step}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Live view                                                                    */
/* -------------------------------------------------------------------------- */

function LiveFrame({ src, interactive, title }: { src: string; interactive: boolean; title: string }) {
  return (
    <iframe
      src={src}
      title={title}
      // Browserbase's live view needs scripts and its own origin; nothing else.
      sandbox="allow-same-origin allow-scripts"
      allow="clipboard-read; clipboard-write"
      className={cn("absolute inset-0 size-full border-0 bg-white", !interactive && "pointer-events-none")}
    />
  );
}

/** Address bar shared by the card and the expanded view. */
function AddressBar({ view, live, className }: { view: BrowserView; live: boolean; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      {live ? (
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-red-600 uppercase dark:text-red-400">
          <span className="size-1.5 animate-pulse rounded-full bg-red-500" />
          Live
        </span>
      ) : (
        <HugeiconsIcon icon={Globe02Icon} size={14} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />
      )}
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-xs font-medium">{view.title || hostOf(view.url) || "Cloud browser"}</p>
        {view.url && <p className="truncate text-[10px] text-muted-foreground">{view.url}</p>}
      </div>
    </div>
  );
}

/**
 * The agent's cloud browser inside a chat reply: a live preview while it
 * works, with Take control and Expand, then a compact summary once closed.
 */
export function BrowserCard({ view, streaming, controls }: { view: BrowserView; streaming: boolean; controls: BrowserControls }) {
  const [expanded, setExpanded] = useState(false);

  if (view.status === "closed" || view.status === "moved") {
    return (
      <div className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs">
        <HugeiconsIcon icon={Globe02Icon} size={14} strokeWidth={1.75} className="shrink-0 text-brand-accent" />
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {view.status === "moved" ? (
            "Browser session continued below"
          ) : (
            <>
              Browsed {view.pages || 1} page{view.pages === 1 ? "" : "s"} · session closed
              {view.url && (
                <>
                  {" · "}
                  <a href={view.url} target="_blank" rel="noreferrer" className="font-medium text-foreground underline-offset-2 hover:underline">
                    {hostOf(view.url)}
                  </a>
                </>
              )}
            </>
          )}
        </span>
      </div>
    );
  }

  if (view.status === "starting" || !view.liveUrl) {
    return (
      <div className="overflow-hidden rounded-xl border">
        <div className="flex aspect-[16/10] flex-col items-center justify-center gap-2 bg-brand-accent/[0.06] text-xs text-muted-foreground">
          <Spinner className="size-4" />
          {view.action ?? "Starting the cloud browser"}…
        </div>
      </div>
    );
  }

  const active = controls.activeId === view.sessionId;
  const controlling = active && controls.controlling;
  const working = streaming && !!view.action;
  const takeover = active && !controlling && view.takeover;

  const takeControl = () => {
    controls.onTakeControl();
    setExpanded(true);
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "overflow-hidden rounded-xl border bg-background shadow-sm transition-shadow",
          controlling && "border-amber-500/60 ring-3 ring-amber-500/25",
          working && !controlling && "border-brand-accent/40 shadow-brand/10",
        )}
      >
        <div className="flex items-center gap-2 border-b bg-muted/40 px-2.5 py-1.5">
          <AddressBar view={view} live={active} className="flex-1" />
          <button
            type="button"
            aria-label="Expand browser"
            onClick={() => setExpanded(true)}
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
          >
            <HugeiconsIcon icon={Maximize01Icon} size={13} strokeWidth={2} />
          </button>
        </div>

        <div className="group relative aspect-[16/10] bg-muted/40">
          {expanded ? (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">Showing in the expanded view</div>
          ) : (
            <LiveFrame src={view.liveUrl} interactive={controlling} title="Cloud browser live view" />
          )}
          {!controlling && !expanded && (
            // Catches clicks so the preview isn't driven by accident.
            <button
              type="button"
              aria-label="Expand browser"
              onClick={() => setExpanded(true)}
              className="absolute inset-0 cursor-zoom-in bg-transparent"
            />
          )}
          {working && !expanded && (
            <div className="pointer-events-none absolute inset-x-2 bottom-2 flex">
              <span className="flex max-w-full items-center gap-1.5 truncate rounded-full bg-background/90 px-2.5 py-1 text-[11px] font-medium shadow-md ring-1 ring-foreground/10 backdrop-blur">
                <Spinner className="size-3 shrink-0" />
                <span className="truncate">{view.action}</span>
              </span>
            </div>
          )}
          {controlling && !expanded && (
            <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
              You&apos;re in control
            </span>
          )}
        </div>
      </div>

      {takeover && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/[0.07] px-3 py-2.5 text-xs">
          <HugeiconsIcon icon={LockPasswordIcon} size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{TAKEOVER_TITLES[takeover.kind]}</p>
            <p className="mt-0.5 text-muted-foreground">{takeover.reason} Take control, finish it in the browser, then press Continue.</p>
          </div>
        </div>
      )}

      {active && (
        <div className="flex flex-wrap items-center gap-1.5">
          {controlling ? (
            <>
              <Button size="xs" onClick={controls.onContinue}>
                <HugeiconsIcon icon={PlayIcon} data-icon="inline-start" strokeWidth={2} />
                Continue task
              </Button>
              <Button size="xs" variant="outline" onClick={controls.onRelease}>
                Hand back
              </Button>
            </>
          ) : (
            <Button size="xs" variant={takeover ? "default" : "outline"} onClick={takeControl}>
              <HugeiconsIcon icon={Hold04Icon} data-icon="inline-start" strokeWidth={2} />
              Take control
            </Button>
          )}
          <Button size="xs" variant="ghost" onClick={() => setExpanded(true)}>
            <HugeiconsIcon icon={Maximize01Icon} data-icon="inline-start" strokeWidth={2} />
            Expand
          </Button>
          {!streaming && !controlling && <span className="ml-auto text-[10px] text-muted-foreground">Closes after 2 min idle</span>}
        </div>
      )}

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="flex w-[min(96vw,1400px)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none" showCloseButton>
          <DialogTitle className="sr-only">Cloud browser</DialogTitle>
          <div className="flex items-center gap-3 border-b bg-muted/40 py-2 pr-12 pl-3">
            <AddressBar view={view} live={active} className="flex-1" />
            {working && (
              <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
                <Spinner className="size-3" />
                {view.action}
              </span>
            )}
            {active &&
              (controlling ? (
                <>
                  <Button size="sm" variant="outline" onClick={controls.onRelease}>
                    Hand back
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      setExpanded(false);
                      controls.onContinue();
                    }}
                  >
                    <HugeiconsIcon icon={PlayIcon} data-icon="inline-start" strokeWidth={2} />
                    Continue task
                  </Button>
                </>
              ) : (
                <Button size="sm" onClick={controls.onTakeControl}>
                  <HugeiconsIcon icon={Hold04Icon} data-icon="inline-start" strokeWidth={2} />
                  Take control
                </Button>
              ))}
          </div>
          <div className={cn("relative aspect-[16/10] max-h-[80vh] w-full bg-muted/40", controlling && "ring-3 ring-amber-500/40 ring-inset")}>
            {expanded && view.liveUrl && <LiveFrame src={view.liveUrl} interactive={controlling} title="Cloud browser live view (expanded)" />}
          </div>
          {takeover && (
            <div className="flex items-center gap-2 border-t bg-amber-500/[0.07] px-3 py-2 text-xs">
              <HugeiconsIcon icon={LockPasswordIcon} size={14} strokeWidth={1.75} className="shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="min-w-0 flex-1">{takeover.reason}</span>
              <HugeiconsIcon icon={ArrowRight01Icon} size={14} strokeWidth={2} className="text-muted-foreground" />
              <span className="text-muted-foreground">Take control to do it</span>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
