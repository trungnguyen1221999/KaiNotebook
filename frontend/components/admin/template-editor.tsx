"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2, TriangleAlert } from "lucide-react";

import { CustomPaper, PAPER_HEIGHT, PAPER_WIDTH } from "@/components/templates/custom-paper";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { createTemplate, deleteTemplate, setTemplatePublished, updateTemplate } from "@/lib/admin/actions";
import type { AdminTemplate } from "@/lib/admin/types";
import { TEMPLATE_CATEGORIES, type TemplateCategory, type TemplateLayer } from "@/lib/notebooks/templates";

type Kind = TemplateLayer["kind"];

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "Lines", label: "Ruled lines" },
  { kind: "Grid", label: "Grid" },
  { kind: "Dots", label: "Dots" },
  { kind: "Box", label: "Box" },
  { kind: "Label", label: "Label" },
];

/** The most parts one template may have (the backend refuses more). */
const MAX_LAYERS = 60;

const BASE: TemplateLayer = {
  kind: "Lines",
  x: 48,
  y: 96,
  width: 720,
  height: 900,
  color: "#94a3b8",
  fill: null,
  spacing: 0,
  thickness: 0,
  radius: 0,
  text: null,
  fontSize: 0,
  bold: false,
  align: "Left",
  opacity: 1,
};

/** A new part of a kind, with values that are valid and look reasonable on the page. */
function newLayer(kind: Kind): TemplateLayer {
  switch (kind) {
    case "Lines":
      return { ...BASE, kind, spacing: 32, thickness: 1, opacity: 0.7 };
    case "Grid":
      return { ...BASE, kind, spacing: 24, thickness: 0.5, opacity: 0.7 };
    case "Dots":
      return { ...BASE, kind, spacing: 24, thickness: 2, opacity: 0.7 };
    case "Box":
      return { ...BASE, kind, y: 48, height: 120, thickness: 1.5, radius: 12 };
    default:
      return { ...BASE, kind, y: 40, height: 40, color: "#0f172a", text: "Title", fontSize: 24, bold: true };
  }
}

type Item = { key: number; layer: TemplateLayer };

let lastKey = 0;
const item = (layer: TemplateLayer): Item => ({ key: ++lastKey, layer });

export function TemplateEditor({ existing }: { existing?: AdminTemplate }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const [saved, setSaved] = useState(existing);
  const t = saved?.template;
  const [name, setName] = useState(t?.name ?? "");
  const [description, setDescription] = useState(t?.description ?? "");
  const [category, setCategory] = useState<TemplateCategory>(t?.category ?? "basic");
  const [emoji, setEmoji] = useState(t?.emoji ?? "📄");
  const [background, setBackground] = useState(t?.spec.background ?? "#ffffff");
  const [items, setItems] = useState<Item[]>(() => (t?.spec.layers ?? [newLayer("Lines")]).map(item));
  const [error, setError] = useState<string | null>(null);

  const spec = { background, layers: items.map((i) => i.layer) };
  const inUse = saved ? saved.usage.notebooks + saved.usage.pages : 0;

  const change = (key: number, patch: Partial<TemplateLayer>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, layer: { ...i.layer, ...patch } } : i)));
  const remove = (key: number) => setItems((all) => all.filter((i) => i.key !== key));
  const move = (index: number, by: -1 | 1) =>
    setItems((all) => {
      const to = index + by;
      if (to < 0 || to >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[to]] = [copy[to], copy[index]];
      return copy;
    });

  const onSave = () =>
    start(async () => {
      setError(null);
      const input = { name, description, category, emoji, spec };
      const result = await (saved ? updateTemplate(saved.template.id, input) : createTemplate(input)).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
      if (!result.ok) return setError(result.error);
      toast.add({ title: saved ? "Template saved" : "Template made as a draft", type: "success" });
      if (!saved) return router.replace(`/admin/templates/${result.template.template.id}`);
      setSaved(result.template);
      router.refresh();
    });

  const onPublish = (published: boolean) =>
    start(async () => {
      if (!saved) return;
      setError(null);
      const result = await setTemplatePublished(saved.template.id, published).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
      if (!result.ok) return setError(result.error);
      setSaved(result.template);
      toast.add({ title: published ? "Offered to everyone" : "No longer offered", type: "success" });
      router.refresh();
    });

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-6">
        <header className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold tracking-tight">{saved ? "Edit template" : "New template"}</h2>
          {saved && <Badge className={t?.published ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"}>{t?.published ? "Offered" : "Draft"}</Badge>}
          {saved && (
            <span className="text-xs text-muted-foreground">
              Used by {saved.usage.notebooks} {saved.usage.notebooks === 1 ? "notebook" : "notebooks"} and {saved.usage.pages} {saved.usage.pages === 1 ? "page" : "pages"} · version {t?.version}
            </span>
          )}
        </header>

        <Card>
          <CardHeader>
            <CardTitle>About</CardTitle>
            <CardDescription>What people see when they pick it.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Name">
              <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Reading log" />
            </Field>
            <Field label="Category">
              <NativeSelect className="w-full" value={category} onChange={(e) => setCategory(e.target.value as TemplateCategory)}>
                {TEMPLATE_CATEGORIES.map((c) => (
                  <NativeSelectOption key={c.id} value={c.id}>
                    {c.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <Input value={description} maxLength={120} onChange={(e) => setDescription(e.target.value)} placeholder="Titles, a grid and a notes panel" />
            </Field>
            <Field label="Emoji">
              <Input value={emoji} maxLength={8} onChange={(e) => setEmoji(e.target.value)} className="w-24" />
            </Field>
            <Field label="Page colour">
              <ColorInput label="Page colour" value={background} onChange={setBackground} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Parts</CardTitle>
            <CardDescription>
              Drawn from the top down, so a later part is over an earlier one. A page is {PAPER_WIDTH}×{PAPER_HEIGHT}, measured from the top left.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {items.length === 0 && <p className="text-sm text-muted-foreground">No parts: the page is just its colour.</p>}
            {items.map((i, index) => (
              <LayerEditor
                key={i.key}
                layer={i.layer}
                first={index === 0}
                last={index === items.length - 1}
                onChange={(patch) => change(i.key, patch)}
                onMove={(by) => move(index, by)}
                onRemove={() => remove(i.key)}
              />
            ))}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {KINDS.map((k) => (
                <Button key={k.kind} variant="outline" size="sm" disabled={items.length >= MAX_LAYERS} onClick={() => setItems((all) => [...all, item(newLayer(k.kind))])}>
                  <Plus data-icon="inline-start" />
                  {k.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={pending} onClick={onSave}>
            {pending && <Spinner data-icon="inline-start" />}
            {saved ? "Save changes" : "Save as draft"}
          </Button>
          {saved && (
            <Button variant="outline" disabled={pending} onClick={() => onPublish(!t?.published)}>
              {t?.published ? "Stop offering" : "Offer to everyone"}
            </Button>
          )}
          {saved && <DeleteTemplateButton id={saved.template.id} name={t?.name ?? ""} inUse={inUse > 0} />}
        </div>
        {saved && <p className="text-xs text-muted-foreground">Saving restyles every page that uses this template at once. Offering it also needs it saved first.</p>}
      </div>

      <aside aria-label="Preview" className="lg:sticky lg:top-8">
        <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Preview</p>
        <div className="relative mx-auto aspect-[816/1056] w-full max-w-72 overflow-hidden rounded-lg shadow-md ring-1 ring-black/10">
          <CustomPaper spec={spec} />
        </div>
      </aside>
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`grid gap-1.5 text-sm ${className ?? ""}`}>
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <span className="flex items-center gap-2">
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-12 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
      />
      <span className="font-mono text-xs text-muted-foreground">{value}</span>
    </span>
  );
}

/** A number the admin types: it keeps what is being typed and only passes on a finished number. */
function NumField({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (value: number) => void; step?: number }) {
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

function LayerEditor({
  layer: l,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  layer: TemplateLayer;
  first: boolean;
  last: boolean;
  onChange: (patch: Partial<TemplateLayer>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const label = KINDS.find((k) => k.kind === l.kind)?.label ?? l.kind;
  const regionOnly = l.kind === "Label";

  return (
    <fieldset className="space-y-3 rounded-xl border p-3">
      <legend className="sr-only">{label}</legend>
      <div className="flex items-center gap-2">
        <h3 className="mr-auto text-sm font-medium">{label}</h3>
        <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={first} onClick={() => onMove(-1)}>
          <ArrowUp />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={last} onClick={() => onMove(1)}>
          <ArrowDown />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Remove this part" onClick={onRemove}>
          <Trash2 />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumField label="Left" value={l.x} onChange={(x) => onChange({ x })} />
        <NumField label="Top" value={l.y} onChange={(y) => onChange({ y })} />
        <NumField label="Width" value={l.width} onChange={(width) => onChange({ width })} />
        <NumField label="Height" value={l.height} onChange={(height) => onChange({ height })} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={l.kind === "Label" ? "Text colour" : l.kind === "Box" ? "Border colour" : "Colour"}>
          <ColorInput label="Colour" value={l.color} onChange={(color) => onChange({ color })} />
        </Field>
        <NumField label="Strength (0.05–1)" value={l.opacity} step={0.05} onChange={(opacity) => onChange({ opacity })} />

        {(l.kind === "Lines" || l.kind === "Grid" || l.kind === "Dots") && <NumField label="Spacing" value={l.spacing} onChange={(spacing) => onChange({ spacing })} />}
        {l.kind !== "Label" && <NumField label={l.kind === "Dots" ? "Dot size" : l.kind === "Box" ? "Border width" : "Line width"} value={l.thickness} step={0.25} onChange={(thickness) => onChange({ thickness })} />}

        {l.kind === "Box" && (
          <>
            <NumField label="Corner radius" value={l.radius} onChange={(radius) => onChange({ radius })} />
            <Field label="Fill">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  aria-label="Fill the box"
                  checked={l.fill !== null}
                  onChange={(e) => onChange({ fill: e.target.checked ? "#e2e8f0" : null })}
                  className="size-4"
                />
                {l.fill !== null && <ColorInput label="Fill colour" value={l.fill} onChange={(fill) => onChange({ fill })} />}
              </span>
            </Field>
          </>
        )}
      </div>

      {regionOnly && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Text" className="col-span-2">
            <Input value={l.text ?? ""} maxLength={80} onChange={(e) => onChange({ text: e.target.value })} />
          </Field>
          <NumField label="Font size" value={l.fontSize} onChange={(fontSize) => onChange({ fontSize })} />
          <Field label="Align">
            <NativeSelect className="w-full" value={l.align} onChange={(e) => onChange({ align: e.target.value as TemplateLayer["align"] })}>
              <NativeSelectOption value="Left">Left</NativeSelectOption>
              <NativeSelectOption value="Center">Centre</NativeSelectOption>
              <NativeSelectOption value="Right">Right</NativeSelectOption>
            </NativeSelect>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={l.bold} onChange={(e) => onChange({ bold: e.target.checked })} className="size-4" />
            Bold
          </label>
        </div>
      )}
    </fieldset>
  );
}

/** Deletes the template when nobody uses it; one in use can only be stopped being offered. */
function DeleteTemplateButton({ id, name, inUse }: { id: string; name: string; inUse: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const onDelete = () =>
    start(async () => {
      setError(null);
      const result = await deleteTemplate(id).catch(() => ({ ok: false as const, error: "Couldn't delete the template. Please try again." }));
      if (!result.ok) return setError(result.error);
      toast.add({ title: "Template deleted", type: "success" });
      router.replace("/admin/templates");
    });

  return (
    <>
      <Button
        variant="outline"
        className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        disabled={inUse}
        title={inUse ? "In use. Stop offering it instead." : undefined}
        onClick={() => setOpen(true)}
      >
        <Trash2 data-icon="inline-start" />
        Delete
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <Trash2 />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
            <AlertDialogDescription>Nobody uses it, so nothing changes for anyone. It can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button disabled={pending} onClick={onDelete} className="bg-destructive text-white hover:bg-destructive/90">
              {pending && <Spinner data-icon="inline-start" />}
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
