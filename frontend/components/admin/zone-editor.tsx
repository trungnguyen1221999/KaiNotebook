"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";

import { ColorInput, Field, NumField } from "@/components/admin/editor-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { TemplateZone } from "@/lib/notebooks/templates";

type Kind = TemplateZone["kind"];

export const ZONE_KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "Flow", label: "Writing area", hint: "One area text is written into, line after line" },
  { kind: "Field", label: "Single line", hint: "One line, such as a title or a date" },
  { kind: "Rows", label: "Rows", hint: "Printed rows; each entry takes the next row, or the one it names" },
  { kind: "Cells", label: "Cells", hint: "Separate boxes (days, cards); each entry gets its own" },
];

/** The most sections one template may have (the backend refuses more). */
export const MAX_ZONES = 12;

/** A section as the editor holds it: the data, and the other names as the admin is typing them. */
export type ZoneItem = { key: number; zone: TemplateZone; aliases: string };

let lastKey = 0;
export const zoneItem = (zone: TemplateZone): ZoneItem => ({ key: ++lastKey, zone, aliases: zone.aliases.join(", ") });

/** What the other names typed in the editor mean: separated by commas, empty ones dropped. */
export const aliasesOf = (text: string) => text.split(",").map((a) => a.trim()).filter(Boolean);

const BASE: TemplateZone = {
  id: "",
  label: "",
  aliases: [],
  purpose: "",
  kind: "Flow",
  sit: "Line",
  x: 60,
  y: 140,
  width: 696,
  height: 800,
  count: 1,
  columns: 1,
  gap: 0,
  rule: 32,
  inset: 0,
  top: 0,
  marker: "None",
  keys: "Index",
  firstKey: 0,
  maxSize: "Lg",
  center: false,
  guides: true,
  color: "#94a3b8",
  opacity: 0.7,
  accent: null,
  inverse: false,
  placeholder: false,
  accepts: [],
  tableColumns: [],
  spots: [],
};

/** A new section of a kind, with values that are valid and look reasonable, and an id nobody else has. */
export function newZone(kind: Kind, taken: string[]): TemplateZone {
  let n = taken.length + 1;
  while (taken.includes(`section-${n}`)) n++;
  const base = { ...BASE, id: `section-${n}`, kind };
  switch (kind) {
    case "Field":
      return { ...base, label: "Title", purpose: "the page title, one short line", y: 60, height: 44, rule: 36 };
    case "Rows":
      return { ...base, label: "To-do", purpose: "one short task per row", sit: "Row", y: 140, height: 320, count: 8, rule: 0, marker: "Check", inset: 28, maxSize: "Md" };
    case "Cells":
      return { ...base, label: "Cards", purpose: "one short idea per card", sit: "Top", y: 140, height: 300, count: 6, columns: 2, gap: 12, rule: 0, inset: 8, top: 22, maxSize: "Md" };
    default:
      return { ...base, label: "Notes", purpose: "free notes", y: 140, height: 800 };
  }
}

/** Where on the page the AI and the voice writer may put text, and how: one section of a template. */
export function ZoneEditor({
  zone: z,
  aliases,
  first,
  last,
  onChange,
  onAliases,
  onMove,
  onRemove,
}: {
  zone: TemplateZone;
  aliases: string;
  first: boolean;
  last: boolean;
  onChange: (patch: Partial<TemplateZone>) => void;
  onAliases: (text: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const kind = ZONE_KINDS.find((k) => k.kind === z.kind);
  const sits: TemplateZone["sit"][] = z.kind === "Flow" ? ["Line", "Top"] : z.kind === "Rows" ? ["Row", "Top", "Middle"] : z.kind === "Cells" ? ["Top", "Middle"] : [];

  return (
    <fieldset className="space-y-3 rounded-xl border border-indigo-500/30 p-3">
      <legend className="sr-only">{z.label || kind?.label}</legend>
      <div className="flex items-center gap-2">
        <h3 className="mr-auto text-sm font-medium">
          {z.label || "Untitled section"} <span className="font-normal text-muted-foreground">· {kind?.label.toLowerCase()}</span>
        </h3>
        <Button variant="ghost" size="icon-sm" aria-label="Move section up" disabled={first} onClick={() => onMove(-1)}>
          <ArrowUp />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Move section down" disabled={last} onClick={() => onMove(1)}>
          <ArrowDown />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Remove this section" onClick={onRemove}>
          <Trash2 />
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Label (a ## heading of this name sends text here)">
          <Input value={z.label} maxLength={40} onChange={(e) => onChange({ label: e.target.value })} />
        </Field>
        <Field label="Id (what the AI calls it)">
          <Input value={z.id} maxLength={24} className="font-mono" onChange={(e) => onChange({ id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
        </Field>
        <Field label="Kind">
          <NativeSelect
            className="w-full"
            value={z.kind}
            onChange={(e) => {
              const next = newZone(e.target.value as Kind, []);
              // Keep what the admin already set; take the new kind's shape (rows, columns, lines).
              onChange({ kind: next.kind, sit: next.sit, count: next.count, columns: next.columns, gap: next.gap, rule: next.rule, marker: next.marker, keys: "Index", firstKey: 0 });
            }}
          >
            {ZONE_KINDS.map((k) => (
              <NativeSelectOption key={k.kind} value={k.kind}>
                {k.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field label="What it is for (the AI reads this)" className="sm:col-span-2">
          <Input value={z.purpose} maxLength={120} onChange={(e) => onChange({ purpose: e.target.value })} />
        </Field>
        <Field label="Other names (comma separated)">
          <Input value={aliases} onChange={(e) => onAliases(e.target.value)} placeholder="tasks, checklist" />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumField label="Left" value={z.x} onChange={(x) => onChange({ x })} />
        <NumField label="Top" value={z.y} onChange={(y) => onChange({ y })} />
        <NumField label="Width" value={z.width} onChange={(width) => onChange({ width })} />
        <NumField label="Height" value={z.height} onChange={(height) => onChange({ height })} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {sits.length > 0 && (
          <Field label="Text sits">
            <NativeSelect className="w-full" value={z.sit} onChange={(e) => onChange({ sit: e.target.value as TemplateZone["sit"] })}>
              {sits.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {{ Line: "On the lines", Row: "Centred in a row", Top: "At the top", Middle: "In the middle" }[s]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
        {(z.kind === "Field" || (z.kind === "Flow" && z.sit === "Line")) && <NumField label="Line distance" value={z.rule} onChange={(rule) => onChange({ rule })} />}
        {(z.kind === "Rows" || z.kind === "Cells") && <NumField label={z.kind === "Rows" ? "Rows" : "Cells"} value={z.count} onChange={(count) => onChange({ count })} />}
        {z.kind === "Cells" && (
          <>
            <NumField label="Columns" value={z.columns} onChange={(columns) => onChange({ columns })} />
            <NumField label="Gap" value={z.gap} onChange={(gap) => onChange({ gap })} />
          </>
        )}
        {z.kind === "Rows" && (
          <Field label="Marker">
            <NativeSelect className="w-full" value={z.marker} onChange={(e) => onChange({ marker: e.target.value as TemplateZone["marker"] })}>
              <NativeSelectOption value="None">None</NativeSelectOption>
              <NativeSelectOption value="Check">Checkbox</NativeSelectOption>
              <NativeSelectOption value="Number">Number</NativeSelectOption>
            </NativeSelect>
          </Field>
        )}
        {(z.kind === "Rows" || z.kind === "Cells") && (
          <Field label="An entry names its">
            <NativeSelect
              className="w-full"
              value={z.keys}
              onChange={(e) => {
                const keys = e.target.value as TemplateZone["keys"];
                onChange({ keys, firstKey: keys === "Hours" ? z.firstKey || 7 : 0 });
              }}
            >
              <NativeSelectOption value="Index">Nothing (next free)</NativeSelectOption>
              {z.kind === "Rows" && <NativeSelectOption value="Hours">Hour</NativeSelectOption>}
              {z.kind === "Cells" && <NativeSelectOption value="Weekdays">Weekday</NativeSelectOption>}
              {z.kind === "Cells" && <NativeSelectOption value="Days">Day of the month</NativeSelectOption>}
            </NativeSelect>
          </Field>
        )}
        {z.keys === "Hours" && <NumField label="First hour (0–23)" value={z.firstKey} onChange={(firstKey) => onChange({ firstKey })} />}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumField label="Indent" value={z.inset} onChange={(inset) => onChange({ inset })} />
        <NumField label="Space above text" value={z.top} onChange={(top) => onChange({ top })} />
        <Field label="Largest text">
          <NativeSelect className="w-full" value={z.maxSize} onChange={(e) => onChange({ maxSize: e.target.value as TemplateZone["maxSize"] })}>
            <NativeSelectOption value="Sm">Small</NativeSelectOption>
            <NativeSelectOption value="Md">Medium</NativeSelectOption>
            <NativeSelectOption value="Lg">Large</NativeSelectOption>
          </NativeSelect>
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" checked={z.center} onChange={(e) => onChange({ center: e.target.checked })} className="size-4" />
          Centre the text
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={z.guides} onChange={(e) => onChange({ guides: e.target.checked })} className="size-4" />
          Print its guides (lines, row dividers, borders)
        </label>
        {z.guides && (
          <>
            <Field label="Guide colour">
              <ColorInput label="Guide colour" value={z.color} onChange={(color) => onChange({ color })} />
            </Field>
            <div className="w-32">
              <NumField label="Strength (0.05–1)" value={z.opacity} step={0.05} onChange={(opacity) => onChange({ opacity })} />
            </div>
          </>
        )}
      </div>
    </fieldset>
  );
}
