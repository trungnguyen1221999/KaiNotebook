"use client";

import { useState, useTransition } from "react";
import { CircleCheck, CircleX, KeyRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { saveIntegration, testIntegration } from "@/lib/admin/actions";
import { DEMO_DISABLED, useIsDemo } from "@/components/admin/demo-context";
import type { Integration, IntegrationField, IntegrationTest, SettingSource } from "@/lib/admin/types";
import { cn } from "@/lib/utils";

const SOURCE: Record<SettingSource, { label: string; className: string }> = {
  Database: { label: "Saved here", className: "bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  Configuration: { label: "From configuration", className: "bg-muted text-muted-foreground" },
  Unset: { label: "Not set", className: "bg-amber-500/10 text-amber-700 dark:text-amber-400" },
};

/** What goes in the input when the card opens: a plain setting shows its value; a secret starts empty, so a key is never put back on the page. */
const initialDrafts = (fields: IntegrationField[]) => Object.fromEntries(fields.map((f) => [f.key, f.secret ? "" : (f.value ?? "")]));

/**
 * One outside service: its settings, where each one comes from, a form to change them and a button to check the provider accepts them.
 * Nothing is sent until Save. A secret is only replaced when something is typed; it is never shown whole, only its last four characters.
 */
export function IntegrationCard({ initial, canStoreSecrets }: { initial: Integration; canStoreSecrets: boolean }) {
  const demo = useIsDemo();
  const [service, setService] = useState(initial);
  const [drafts, setDrafts] = useState(() => initialDrafts(initial.fields));
  const [test, setTest] = useState<IntegrationTest | null>(null);
  const [saving, startSaving] = useTransition();
  const [testing, startTesting] = useTransition();

  const apply = (integration: Integration) => {
    setService(integration);
    setDrafts(initialDrafts(integration.fields));
    setTest(null);
  };

  /** Only what the admin changed: a typed secret, or a plain setting that differs from what is saved. */
  const changes = () =>
    Object.fromEntries(
      service.fields
        .map((f) => [f.key, drafts[f.key].trim()] as const)
        .filter(([key, value]) => {
          const field = service.fields.find((f) => f.key === key)!;
          return field.secret ? value !== "" : value !== (field.value ?? "");
        }),
    );

  const save = (values: Record<string, string>, done: string) =>
    startSaving(async () => {
      const result = await saveIntegration(service.id, values).catch(() => null);
      if (!result) return void toast.add({ title: "Couldn't save", description: "Please try again.", type: "error" });
      if (!result.ok) return void toast.add({ title: "Couldn't save", description: result.error, type: "error" });
      apply(result.integration);
      toast.add({ title: done, description: `${result.integration.name} uses the new settings now; no restart is needed.`, type: "success" });
    });

  const runTest = () =>
    startTesting(async () => {
      const result = await testIntegration(service.id).catch(() => null);
      setTest(result?.ok ? result.result : { ok: false, message: result?.ok === false ? result.error : "Couldn't run the test." });
    });

  const pending = changes();
  const dirty = Object.keys(pending).length > 0;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>{service.name}</CardTitle>
            <CardDescription>{service.description}</CardDescription>
          </div>
          <Badge className={cn(service.configured ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>
            {service.configured ? "Set up" : "Not set up"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <form
          id={`integration-${service.id}`}
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (dirty) save(pending, "Saved");
          }}
        >
          {service.fields.map((field) => {
            const source = SOURCE[field.source];
            const locked = field.secret && !canStoreSecrets;
            return (
              <div key={field.key} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor={`${service.id}-${field.key}`} className="text-sm font-medium">
                    {field.label}
                    {field.required && <span className="text-muted-foreground"> *</span>}
                  </label>
                  <span className="flex items-center gap-2">
                    <Badge className={source.className}>{source.label}</Badge>
                    {field.source === "Database" && (
                      <Button type="button" size="xs" variant="ghost" disabled={saving || demo} onClick={() => save({ [field.key]: "" }, "Back to the configuration value")}>
                        Use configuration
                      </Button>
                    )}
                  </span>
                </div>
                <Input
                  id={`${service.id}-${field.key}`}
                  name={field.key}
                  type={field.secret ? "password" : "text"}
                  autoComplete="off"
                  spellCheck={false}
                  value={drafts[field.key]}
                  disabled={locked || demo}
                  placeholder={field.secret ? (field.value ? `${field.value}  (type a new key to replace it)` : "Paste the key") : "Not set"}
                  onChange={(e) => setDrafts((d) => ({ ...d, [field.key]: e.target.value }))}
                />
                {field.prefix && <p className="text-xs text-muted-foreground">Starts with <code className="font-mono">{field.prefix}</code></p>}
                {locked && <p className="text-xs text-muted-foreground">Keys can&apos;t be saved here until the backend has a master key.</p>}
              </div>
            );
          })}
        </form>
        {test && (
          <p className={cn("mt-4 flex items-start gap-2 text-sm", test.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")} role="status">
            {test.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden />}
            {test.message}
          </p>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="outline" disabled={testing || dirty || demo} onClick={runTest} title={demo ? DEMO_DISABLED : dirty ? "Save first: the test uses the saved settings" : undefined}>
          <KeyRound data-icon="inline-start" />
          {testing ? "Testing…" : "Test connection"}
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" disabled={!dirty || saving} onClick={() => setDrafts(initialDrafts(service.fields))}>
            Discard
          </Button>
          <Button type="submit" form={`integration-${service.id}`} disabled={!dirty || saving || demo} title={demo ? DEMO_DISABLED : undefined}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}
