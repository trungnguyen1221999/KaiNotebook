"use client";

import { useState } from "react";
import { BookOpenText, Check, Cloud, Database, KeyRound, ShieldCheck, Sparkles } from "lucide-react";

import { ConnectDialog } from "@/components/dashboard/cloudhike-connect";
import { SettingsRow, SettingsSection } from "@/components/settings/section";
import { Button } from "@/components/ui/button";
import type { BackendSummary } from "@/lib/backend/types";
import { cn } from "@/lib/utils";

const BENEFITS = [
  { icon: BookOpenText, title: "Unlimited notebooks", text: "Notebooks on your own database don’t count toward any plan limit." },
  { icon: Sparkles, title: "AI on your own key", text: "Agent requests use your CloudHike AI credits, without the monthly cap." },
  { icon: Database, title: "Your data, your account", text: "Database, files and scheduled jobs live in your CloudHike workspace." },
  { icon: ShieldCheck, title: "Private and portable", text: "Disconnect any time; your data stays in your CloudHike project." },
];

function State({ on, yes, no }: { on: boolean; yes: string; no: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        on ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground",
      )}
    >
      <span className={cn("size-1.5 rounded-full", on ? "bg-emerald-500" : "bg-muted-foreground/50")} />
      {on ? yes : no}
    </span>
  );
}

/** Settings → CloudHike Connect: what it does, where things run now, and the manage dialog. */
export function ConnectSettings({ summary, own }: { summary: BackendSummary; own: { ai: boolean; data: boolean } }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <section className="overflow-hidden rounded-2xl border bg-gradient-to-br from-brand-accent/[0.06] via-background to-background">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand shadow-lg shadow-brand/20">
            <Cloud className="size-6 text-brand-foreground" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold tracking-tight">Bring your own backend</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Connect your CloudHike.dev workspace and your notebooks, files, scheduled tasks and AI run in your own account. It works on
              every plan, including Free, and lifts the platform’s notebook and AI limits.
            </p>
          </div>
          <Button size="lg" className="shrink-0 rounded-xl" disabled={!summary.configured} onClick={() => setOpen(true)}>
            {summary.connected ? "Manage backend" : "Connect CloudHike"}
          </Button>
        </div>
        {!summary.configured && (
          <p className="border-t px-5 py-3 text-sm text-muted-foreground sm:px-6">
            CloudHike Connect isn’t set up on this server yet. An admin needs to add CLOUDHIKE_CLIENT_ID and CLOUDHIKE_CLIENT_SECRET.
          </p>
        )}
      </section>

      <SettingsSection title="Status" description="Where your data and AI run right now.">
        <SettingsRow label="CloudHike workspace">
          <State on={summary.connected} yes="Connected" no="Not connected" />
        </SettingsRow>
        <SettingsRow label="Notebooks & files" description={own.data ? "Unlimited notebooks." : "Counted toward your plan’s notebook limit."}>
          <State on={own.data} yes="Your backend" no={summary.movePending ? "Moving soon" : "Platform"} />
        </SettingsRow>
        <SettingsRow label="AI agent" description={own.ai ? "Billed to your CloudHike credits." : "Counted toward your plan’s AI allowance."}>
          <State on={own.ai} yes="Your CloudHike AI" no="Platform AI" />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="What you get">
        <ul className="grid gap-3 sm:grid-cols-2">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3 rounded-xl bg-muted/40 p-3 ring-1 ring-border">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background ring-1 ring-border">
                <Icon className="size-4 text-brand-accent" />
              </span>
              <span>
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <KeyRound className="size-3.5" />
          CloudHike usage (database, storage, AI) is billed by CloudHike to your own account.
          {own.ai && own.data && <Check className="ml-auto size-3.5 text-emerald-600" />}
        </p>
      </SettingsSection>

      <ConnectDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
