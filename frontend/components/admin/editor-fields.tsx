"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";

/** The small form widgets the template editor is built from. */

export function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`grid gap-1.5 text-sm ${className ?? ""}`}>
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

/**
 * A colour as the backend keeps it: `#rrggbb` (a trailing `aa` for transparency is kept as it is), or a light and a dark one joined by `|`. The
 * dark one is only there if the admin asks for it.
 */
export function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [light, dark] = value.split("|");
  const join = (l: string, d?: string) => onChange(d ? `${l}|${d}` : l);
  // The colour picker has no transparency, so what follows the six digits is kept.
  const pick = (old: string, hex: string) => hex + old.slice(7);
  const swatch = "h-8 w-12 cursor-pointer rounded-md border border-input bg-transparent p-0.5";

  return (
    <span className="flex flex-wrap items-center gap-2">
      <input type="color" aria-label={dark === undefined ? label : `${label} (light themes)`} value={light.slice(0, 7)} onChange={(e) => join(pick(light, e.target.value), dark)} className={swatch} />
      {dark !== undefined ? (
        <>
          <input type="color" aria-label={`${label} (dark theme)`} value={dark.slice(0, 7)} onChange={(e) => join(light, pick(dark, e.target.value))} className={swatch} />
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => join(light)}>
            Same in dark
          </button>
        </>
      ) : (
        <button type="button" className="text-xs text-muted-foreground underline" onClick={() => join(light, light)}>
          Different in dark
        </button>
      )}
      <span className="font-mono text-xs text-muted-foreground">{value}</span>
    </span>
  );
}

/** A number the admin types: it keeps what is being typed and only passes on a finished number. */
export function NumField({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (value: number) => void; step?: number }) {
  const [text, setText] = useState(String(value));
  return (
    <Field label={label}>
      <Input
        type="number"
        inputMode="decimal"
        step={step}
        value={Number(text) === value ? text : String(value)}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(n)) onChange(n);
        }}
      />
    </Field>
  );
}
