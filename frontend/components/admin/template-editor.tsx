"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2, TriangleAlert } from "lucide-react";

import { CustomPaper, PAPER_HEIGHT, PAPER_WIDTH } from "@/components/templates/custom-paper";
import { ColorInput, Field, NumField } from "@/components/admin/editor-fields";
import { MAX_ZONES, ZONE_KINDS, ZoneEditor, aliasesOf, newZone, zoneItem, type ZoneItem } from "@/components/admin/zone-editor";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { createTemplate, deleteTemplate, setTemplatePublished, updateTemplate } from "@/lib/admin/actions";
import { DEMO_DISABLED, useIsDemo } from "@/components/admin/demo-context";
import type { AdminTemplate } from "@/lib/admin/types";
import { TEMPLATE_CATEGORIES, type TemplateCategory, type TemplateLayer, type TemplateSpec, type TemplateZone } from "@/lib/notebooks/templates";

type Kind = TemplateLayer["kind"];

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "Lines", label: "Ruled lines" },
  { kind: "Grid", label: "Grid" },
  { kind: "Dots", label: "Dots" },
  { kind: "Box", label: "Box" },
  { kind: "Ellipse", label: "Ellipse" },
  { kind: "Label", label: "Label" },
  { kind: "Connector", label: "Connector" },
];

/** The most parts one template may have (the backend refuses more). */
const MAX_LAYERS = 100;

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
  key: null,
  dashed: false,
  rotation: 0,
  tracking: 0,
  uppercase: false,
  mono: false,
  shadow: false,
  from: null,
  to: null,
  movable: false,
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
    case "Ellipse":
      return { ...BASE, kind, y: 48, height: 120, thickness: 1.5 };
    case "Connector":
      return { ...BASE, kind, x: 0, y: 0, width: 816, height: 1056, thickness: 1.5, dashed: true };
    default:
      return { ...BASE, kind, y: 40, height: 40, color: "#0f172a", text: "Title", fontSize: 24, bold: true };
  }
}

type Item = { key: number; layer: TemplateLayer };

let lastKey = 0;
const item = (layer: TemplateLayer): Item => ({ key: ++lastKey, layer });

export function TemplateEditor({ existing }: { existing?: AdminTemplate }) {
  const demo = useIsDemo();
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
  const [zones, setZones] = useState<ZoneItem[]>(() => (t?.spec.zones ?? []).map(zoneItem));
  const [titleZone, setTitleZone] = useState(t?.spec.titleZone ?? "");
  const [guidance, setGuidance] = useState(t?.spec.guidance ?? "");
  const [outlines, setOutlines] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const spec: TemplateSpec = {
    background,
    layers: items.map((i) => i.layer),
    zones: zones.map((z) => ({ ...z.zone, aliases: aliasesOf(z.aliases) })),
    titleZone: titleZone && zones.some((z) => z.zone.id === titleZone) ? titleZone : null,
    guidance: guidance.trim() || null,
  defaultZones: (t?.spec.defaultZones ?? []).filter((d) => zones.some((z) => z.zone.id === d)),
  };
  const inUse = saved ? saved.usage.notebooks + saved.usage.pages : 0;

  const changeZone = (key: number, patch: Partial<TemplateZone>) => setZones((all) => all.map((z) => (z.key === key ? { ...z, zone: { ...z.zone, ...patch } } : z)));
  const moveZone = (index: number, by: -1 | 1) =>
    setZones((all) => {
      const to = index + by;
      if (to < 0 || to >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[to]] = [copy[to], copy[index]];
      return copy;
    });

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
          {saved && <Badge className={t?.published ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"}>{t?.published ? "Offered" : t?.builtInKey ? "Retired" : "Draft"}</Badge>}
          {saved && t?.builtInKey && <Badge variant="secondary">Built-in</Badge>}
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

        <Card>
          <CardHeader>
            <CardTitle>Sections for the AI</CardTitle>
            <CardDescription>
              Where the AI and voice notes may write on this paper, so notes land under the printed headings, on the lines, in the right row or card. Without sections, they treat the page as blank.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {zones.length === 0 && <p className="text-sm text-muted-foreground">No sections.</p>}
            {zones.map((z, index) => (
              <ZoneEditor
                key={z.key}
                zone={z.zone}
                aliases={z.aliases}
                first={index === 0}
                last={index === zones.length - 1}
                onChange={(patch) => changeZone(z.key, patch)}
                onAliases={(text) => setZones((all) => all.map((x) => (x.key === z.key ? { ...x, aliases: text } : x)))}
                onMove={(by) => moveZone(index, by)}
                onRemove={() => setZones((all) => all.filter((x) => x.key !== z.key))}
              />
            ))}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {ZONE_KINDS.map((k) => (
                <Button
                  key={k.kind}
                  variant="outline"
                  size="sm"
                  title={k.hint}
                  disabled={zones.length >= MAX_ZONES}
                  onClick={() => setZones((all) => [...all, zoneItem(newZone(k.kind, all.map((z) => z.zone.id)))])}
                >
                  <Plus data-icon="inline-start" />
                  {k.label}
                </Button>
              ))}
            </div>
            {zones.length > 0 && (
              <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
                <Field label="A “#” title goes to">
                  <NativeSelect className="w-full" value={spec.titleZone ?? ""} onChange={(e) => setTitleZone(e.target.value)}>
                    <NativeSelectOption value="">The first single line, or the first section</NativeSelectOption>
                    {zones.map((z) => (
                      <NativeSelectOption key={z.key} value={z.zone.id}>
                        {z.zone.label || z.zone.id}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="A note to the AI about this paper (optional)" className="sm:col-span-2">
                  <Textarea value={guidance} maxLength={800} rows={3} onChange={(e) => setGuidance(e.target.value)} placeholder="Leave empty and one is made from the sections." />
                </Field>
              </div>
            )}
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
            <Button variant="outline" disabled={pending || demo} title={demo ? DEMO_DISABLED : undefined} onClick={() => onPublish(!t?.published)}>
              {t?.published ? "Stop offering" : "Offer to everyone"}
            </Button>
          )}
          {saved && !t?.builtInKey && <DeleteTemplateButton id={saved.template.id} name={t?.name ?? ""} inUse={inUse > 0} />}
        </div>
        {saved && t?.builtInKey && <p className="text-xs text-muted-foreground">One of the templates the app started with: you can change it or stop offering it, but not delete it.</p>}
        {demo && <p className="text-xs text-muted-foreground">In the demo you can make templates and change the ones you made. Offering a template to everyone, and changing the built-in ones or other people&apos;s, is disabled.</p>}
        {saved && <p className="text-xs text-muted-foreground">Saving restyles every page that uses this template at once. Offering it also needs it saved first.</p>}
      </div>

      <aside aria-label="Preview" className="lg:sticky lg:top-8">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Preview</p>
          {zones.length > 0 && (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={outlines} onChange={(e) => setOutlines(e.target.checked)} className="size-3.5" />
              Show sections
            </label>
          )}
        </div>
        <div className="relative mx-auto aspect-[816/1056] w-full max-w-72 overflow-hidden rounded-lg shadow-md ring-1 ring-black/10">
          <CustomPaper spec={spec} showZones={outlines} />
        </div>
      </aside>
    </div>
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

      {l.kind !== "Connector" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumField label="Left" value={l.x} onChange={(x) => onChange({ x })} />
          <NumField label="Top" value={l.y} onChange={(y) => onChange({ y })} />
          <NumField label="Width" value={l.width} onChange={(width) => onChange({ width })} />
          <NumField label="Height" value={l.height} onChange={(height) => onChange({ height })} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={l.kind === "Label" ? "Text colour" : l.kind === "Box" || l.kind === "Ellipse" ? "Border colour" : "Colour"}>
          <ColorInput label="Colour" value={l.color} onChange={(color) => onChange({ color })} />
        </Field>
        <NumField label="Strength (0.05–1)" value={l.opacity} step={0.05} onChange={(opacity) => onChange({ opacity })} />

        {(l.kind === "Lines" || l.kind === "Grid" || l.kind === "Dots") && <NumField label="Spacing" value={l.spacing} onChange={(spacing) => onChange({ spacing })} />}
        {l.kind !== "Label" && (
          <NumField
            label={l.kind === "Dots" ? "Dot size" : l.kind === "Box" || l.kind === "Ellipse" ? "Border width" : "Line width"}
            value={l.thickness}
            step={0.25}
            onChange={(thickness) => onChange({ thickness })}
          />
        )}

        {l.kind === "Box" && <NumField label="Corner radius" value={l.radius} onChange={(radius) => onChange({ radius })} />}
        {(l.kind === "Box" || l.kind === "Ellipse") && (
          <Field label="Fill">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                aria-label="Fill it"
                checked={l.fill !== null}
                onChange={(e) => onChange({ fill: e.target.checked ? "#e2e8f0" : null })}
                className="size-4"
              />
              {l.fill !== null && <ColorInput label="Fill colour" value={l.fill} onChange={(fill) => onChange({ fill })} />}
            </span>
          </Field>
        )}
      </div>

      {l.kind === "Connector" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="From (name of a part)">
            <Input value={l.from ?? ""} maxLength={24} className="font-mono" onChange={(e) => onChange({ from: e.target.value })} />
          </Field>
          <Field label="To (name of a part)">
            <Input value={l.to ?? ""} maxLength={24} className="font-mono" onChange={(e) => onChange({ to: e.target.value })} />
          </Field>
        </div>
      )}

      {l.kind === "Label" && (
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
          <NumField label="Letter spacing (em)" value={l.tracking} step={0.02} onChange={(tracking) => onChange({ tracking })} />
          <Check label="Bold" checked={l.bold} onChange={(bold) => onChange({ bold })} />
          <Check label="Capitals" checked={l.uppercase} onChange={(uppercase) => onChange({ uppercase })} />
          <Check label="Monospaced" checked={l.mono} onChange={(mono) => onChange({ mono })} />
        </div>
      )}

      {l.kind !== "Lines" && l.kind !== "Grid" && l.kind !== "Dots" && (
        <div className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-4">
          {l.kind !== "Connector" && (
            <Field label="Name (people can rename, hide or move it)">
              <Input value={l.key ?? ""} maxLength={24} className="font-mono" onChange={(e) => onChange({ key: e.target.value.toLowerCase().replace(/[^a-z0-9:-]/g, "") || null })} />
            </Field>
          )}
          {l.key && l.kind !== "Connector" && <Check label="Can be dragged" checked={l.movable} onChange={(movable) => onChange({ movable })} />}
          {(l.kind === "Box" || l.kind === "Ellipse" || l.kind === "Connector") && <Check label="Dashed" checked={l.dashed} onChange={(dashed) => onChange({ dashed })} />}
          {l.kind !== "Connector" && <NumField label="Turn (degrees)" value={l.rotation} step={0.1} onChange={(rotation) => onChange({ rotation })} />}
          {(l.kind === "Box" || l.kind === "Ellipse") && <Check label="Shadow" checked={l.shadow} onChange={(shadow) => onChange({ shadow })} />}
        </div>
      )}
    </fieldset>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 self-end pb-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4" />
      {label}
    </label>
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
