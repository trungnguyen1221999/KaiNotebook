"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { BookOpen, CalendarClock, Clock, Mail, NotebookPen, Sparkles, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { GoogleButton } from "@/components/auth/google-button";
import { useIsGuest } from "@/components/dashboard/account-context";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { TEMPLATE_KEYS, templateInfo } from "@/lib/notebooks/templates";
import { useCustomTemplates } from "@/components/templates/custom-templates-context";
import {
  FREQUENCY_KINDS,
  WEEKDAY_NAMES,
  cronToFrequency,
  describeFrequency,
  formatInZone,
  frequencyToCron,
  nextRuns,
  parseTime,
  type Frequency,
} from "@/lib/scheduler/cron";
import { scheduleDraftSchema, type Destination, type NotebookOption, type ScheduleDraft } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

type Result = { ok: true } | { ok: false; error: string };

type Props = {
  initial: ScheduleDraft;
  notebooks: NotebookOption[];
  submitLabel: string;
  onSubmit: (draft: ScheduleDraft) => Promise<Result>;
  onCancel?: () => void;
  cancelLabel?: string;
  /** Narrow layout for the chat panel. */
  compact?: boolean;
};

function timezones(current: string): string[] {
  let list: string[] = [];
  try {
    list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    // Older browsers: only the current zone and UTC.
  }
  return [...new Set([current, "UTC", ...list])];
}

/** Sensible starting values when switching frequency kinds. */
function switchKind(kind: Frequency["kind"], from: Frequency): Frequency {
  const time = "time" in from ? from.time : "08:00";
  switch (kind) {
    case "daily":
    case "weekdays":
      return { kind, time };
    case "weekly":
      return { kind, days: [1], time };
    case "monthly":
      return { kind, day: 1, time };
    case "hourly":
      return { kind, every: 3, minute: 0 };
    case "custom":
      return { kind, cron: frequencyToCron(from) };
  }
}

const HOUR_STEPS = [1, 2, 3, 4, 6, 8, 12];

const DESTINATIONS: { kind: Destination["kind"]; label: string; hint: string }[] = [
  { kind: "existing", label: "Existing notebook", hint: "A new page every run" },
  { kind: "new", label: "New notebook", hint: "Created now, a page per run" },
  { kind: "per_run", label: "Fresh notebook", hint: "A new notebook every run" },
];

function Section({ icon: Icon, title, children }: { icon: typeof Clock; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h4 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" />
        {title}
      </h4>
      {children}
    </section>
  );
}

export function ScheduleForm({ initial, notebooks, submitLabel, onSubmit, onCancel, cancelLabel = "Cancel", compact }: Props) {
  const { byId, offered } = useCustomTemplates();
  const [draft, setDraft] = useState<ScheduleDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [pending, startTransition] = useTransition();
  const ids = useId();
  const guest = useIsGuest();
  const pathname = usePathname();
  const zones = useMemo(() => timezones(initial.timezone), [initial.timezone]);

  const set = <K extends keyof ScheduleDraft>(key: K, value: ScheduleDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setFreq = (f: Frequency) => set("frequency", f);
  const f = draft.frequency;

  const cron = frequencyToCron(f);
  const upcoming = useMemo(() => nextRuns(cron, draft.timezone, 3), [cron, draft.timezone]);
  const check = scheduleDraftSchema.safeParse(draft);
  const problem = check.success ? null : check.error.issues[0]?.message;

  const destination = draft.destination;
  const setDestination = (kind: Destination["kind"]) => {
    if (kind === destination.kind) return;
    if (kind === "existing") set("destination", { kind, notebookId: notebooks[0]?.id ?? "" });
    else set("destination", { kind, title: "title" in destination ? destination.title : draft.name });
  };

  const submit = () => {
    setTouched(true);
    if (!check.success) return;
    setError(null);
    startTransition(async () => {
      const result = await onSubmit(check.data);
      if (!result.ok) setError(result.error);
    });
  };

  const field = "w-full";
  const twoCol = compact ? "grid gap-2" : "grid gap-2 sm:grid-cols-2";

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Section icon={Sparkles} title="Task">
        <Input
          aria-label="Task name"
          value={draft.name}
          maxLength={100}
          placeholder="Morning trends digest"
          onChange={(e) => set("name", e.target.value)}
        />
        <Textarea
          aria-label="What the agent does on each run"
          value={draft.instructions}
          maxLength={4000}
          placeholder="Find today's trending topics in … and write the top 10 with links."
          onChange={(e) => set("instructions", e.target.value)}
          className="field-sizing-content max-h-56 min-h-24 text-sm leading-relaxed"
        />
      </Section>

      <Section icon={CalendarClock} title="Schedule">
        <div className={twoCol}>
          <NativeSelect
            aria-label="How often"
            className={field}
            value={f.kind}
            onChange={(e) => setFreq(switchKind(e.target.value as Frequency["kind"], f))}
          >
            {FREQUENCY_KINDS.map((k) => (
              <NativeSelectOption key={k.id} value={k.id}>
                {k.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>

          {"time" in f && (
            <Input
              type="time"
              aria-label="Time"
              value={(() => {
                const { h, m } = parseTime(f.time);
                return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
              })()}
              onChange={(e) => e.target.value && setFreq({ ...f, time: e.target.value })}
            />
          )}
          {f.kind === "hourly" && (
            <div className="flex gap-2">
              <NativeSelect aria-label="Every" className="flex-1" value={f.every} onChange={(e) => setFreq({ ...f, every: Number(e.target.value) })}>
                {HOUR_STEPS.map((n) => (
                  <NativeSelectOption key={n} value={n}>
                    Every {n === 1 ? "hour" : `${n} hours`}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect aria-label="Minute" value={f.minute} onChange={(e) => setFreq({ ...f, minute: Number(e.target.value) })}>
                {[0, 15, 30, 45].map((n) => (
                  <NativeSelectOption key={n} value={n}>
                    :{String(n).padStart(2, "0")}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          )}
          {f.kind === "custom" && (
            <Input
              aria-label="Cron expression"
              className="font-mono"
              value={f.cron}
              placeholder="0 8 * * *"
              onChange={(e) => setFreq({ kind: "custom", cron: e.target.value })}
              onBlur={() => {
                // A custom expression that matches a friendly kind becomes that kind.
                const friendly = cronToFrequency(f.cron);
                if (friendly.kind !== "custom") setFreq(friendly);
              }}
            />
          )}
        </div>

        {f.kind === "weekly" && (
          <div role="group" aria-label="Days" className="flex flex-wrap gap-1">
            {WEEKDAY_NAMES.map((name, day) => {
              const on = f.days.includes(day);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const days = on ? f.days.filter((d) => d !== day) : [...f.days, day];
                    if (days.length) setFreq({ ...f, days });
                  }}
                  className={cn(
                    "h-7 min-w-10 rounded-lg border px-2 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    on ? "border-brand-accent/50 bg-brand-accent/10 text-brand-accent" : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  {name}
                </button>
              );
            })}
          </div>
        )}
        {f.kind === "monthly" && (
          <NativeSelect aria-label="Day of month" className={field} value={f.day} onChange={(e) => setFreq({ ...f, day: Number(e.target.value) })}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <NativeSelectOption key={d} value={d}>
                Day {d} of the month
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}

        <NativeSelect aria-label="Timezone" className={field} value={draft.timezone} onChange={(e) => set("timezone", e.target.value)}>
          {zones.map((z) => (
            <NativeSelectOption key={z} value={z}>
              {z.replace(/_/g, " ")}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs">
          <p className="font-medium">{describeFrequency(f)}</p>
          {upcoming.length > 0 ? (
            <p className="mt-0.5 text-muted-foreground">
              Next: {upcoming.map((d) => formatInZone(d, draft.timezone)).join(" · ")}
            </p>
          ) : (
            <p className="mt-0.5 text-destructive">This schedule never runs.</p>
          )}
        </div>
      </Section>

      <Section icon={NotebookPen} title="Results go to">
        <div role="radiogroup" aria-label="Destination" className={cn("grid gap-1.5", compact ? "grid-cols-1" : "sm:grid-cols-3")}>
          {DESTINATIONS.map((d) => {
            const on = destination.kind === d.kind;
            const disabled = d.kind === "existing" && !notebooks.length;
            return (
              <button
                key={d.kind}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                onClick={() => setDestination(d.kind)}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
                  on ? "border-brand-accent/50 bg-brand-accent/[0.07]" : "hover:bg-muted/60",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-3.5 shrink-0 items-center justify-center rounded-full border",
                    on ? "border-brand bg-brand" : "border-muted-foreground/40",
                  )}
                >
                  {on && <span className="size-1.5 rounded-full bg-white" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-medium">{d.label}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{d.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
        {destination.kind === "existing" ? (
          <NativeSelect
            aria-label="Notebook"
            className={field}
            value={destination.notebookId}
            onChange={(e) => set("destination", { kind: "existing", notebookId: e.target.value })}
          >
            {notebooks.map((n) => (
              <NativeSelectOption key={n.id} value={n.id}>
                {n.emoji} {n.title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <Input
            aria-label={destination.kind === "new" ? "New notebook name" : "Notebook name (the run's date is added)"}
            value={destination.title}
            maxLength={destination.kind === "new" ? 80 : 60}
            placeholder={destination.kind === "new" ? "New notebook name" : "Name — each run adds its date"}
            onChange={(e) => set("destination", { kind: destination.kind, title: e.target.value })}
          />
        )}
      </Section>

      <Section icon={BookOpen} title="Page template">
        <NativeSelect aria-label="Page template" className={field} value={draft.template} onChange={(e) => set("template", e.target.value)}>
          {/* A task writes on one of the templates the app started with: the ones on offer, and the one it has even if it has been retired. */}
          {TEMPLATE_KEYS.filter((t) => offered.length === 0 || offered.some((o) => o.builtInKey === t) || draft.template === t).map((t) => (
            <NativeSelectOption key={t} value={t}>
              {templateInfo(t, byId).emoji} {templateInfo(t, byId).name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {guest ? (
          <div className="space-y-2 rounded-lg border px-3 py-2.5">
            <span className="flex items-center gap-3">
              <Mail className="size-4 shrink-0 text-brand-accent" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium">Email notifications</span>
                <span className="block text-[11px] text-muted-foreground">Sign in with Google to receive email notifications.</span>
              </span>
            </span>
            <GoogleButton next={pathname} label="Sign in with Google" />
          </div>
        ) : (
          <label htmlFor={`${ids}-email`} className="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2">
            <Mail className="size-4 shrink-0 text-brand-accent" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium">Email me when it finishes</span>
              <span className="block text-[11px] text-muted-foreground">A summary and a link to the notebook, or why it failed</span>
            </span>
            <Switch id={`${ids}-email`} checked={draft.notifyByEmail} onCheckedChange={(v) => set("notifyByEmail", v)} />
          </label>
        )}
      </Section>

      {(error || (touched && problem)) && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive dark:bg-destructive/20">
          <TriangleAlert className="mt-px size-3.5 shrink-0" />
          {error ?? problem}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            {cancelLabel}
          </Button>
        )}
        <Button type="submit" disabled={pending} className="min-w-28">
          {pending ? <Spinner className="size-3.5" /> : <Clock data-icon="inline-start" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
