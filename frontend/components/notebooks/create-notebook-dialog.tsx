"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ImagePlus, NotebookPen, Plus, TriangleAlert, X } from "lucide-react";

import { useBilling } from "@/components/billing/billing-provider";
import { CoverArt } from "@/components/notebooks/cover-art";
import { TemplatePreview } from "@/components/notebooks/template-preview";
import { BrandIcon } from "@/components/ui/brand-icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { notebooksExhausted } from "@/lib/billing/plans";
import { createNotebook, requestCoverUpload } from "@/lib/notebooks/actions";
import {
  COVER_KEYS,
  COVER_UPLOAD,
  NOTEBOOK_COVERS,
  isCoverUploadType,
  type NotebookCover,
} from "@/lib/notebooks/covers";
import { CustomTemplatePreview } from "@/components/templates/custom-template-preview";
import { useCustomTemplates } from "@/components/templates/custom-templates-context";
import {
  PAGE_TEMPLATES,
  TEMPLATE_CATEGORIES,
  TEMPLATE_KEYS,
  customKey,
  templateInfo,
  type TemplateCategory,
  type TemplateKey,
} from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Provider + triggers                                                        */
/* -------------------------------------------------------------------------- */

const CreateNotebookContext = createContext<(() => void) | null>(null);

/** Mount once (dashboard layout). Any trigger below it opens the shared dialog. */
export function CreateNotebookProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { entitlements, openUpgrade } = useBilling();
  const atLimit = notebooksExhausted(entitlements);
  // At the plan's notebook limit, offer an upgrade instead of a form the server would refuse.
  const openDialog = useMemo(() => () => (atLimit ? openUpgrade("notebooks") : setOpen(true)), [atLimit, openUpgrade]);
  return (
    <CreateNotebookContext.Provider value={openDialog}>
      {children}
      <CreateNotebookDialog open={open} onOpenChange={setOpen} />
    </CreateNotebookContext.Provider>
  );
}

export function useCreateNotebook() {
  const open = useContext(CreateNotebookContext);
  if (!open) throw new Error("useCreateNotebook must be used inside <CreateNotebookProvider>.");
  return open;
}

/** A `Button` that opens the create-notebook dialog. */
export function CreateNotebookButton(props: React.ComponentProps<typeof Button>) {
  const open = useCreateNotebook();
  return <Button {...props} onClick={open} />;
}

/* -------------------------------------------------------------------------- */
/* Dialog                                                                     */
/* -------------------------------------------------------------------------- */

type CoverChoice = { kind: "preset"; key: NotebookCover } | { kind: "custom" };
type CustomCover = { file: File; previewUrl: string };
type Stage = "idle" | "uploading" | "saving";

const DEFAULT_COVER: NotebookCover = "indigo";

const DEFAULTS = {
  title: "",
  cover: { kind: "preset", key: DEFAULT_COVER } as CoverChoice,
  template: "blank" as TemplateKey,
};

function CreateNotebookDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { openUpgrade } = useBilling();

  const { byId, offered } = useCustomTemplates();

  const [title, setTitle] = useState(DEFAULTS.title);
  const [cover, setCover] = useState<CoverChoice>(DEFAULTS.cover);
  const [custom, setCustom] = useState<CustomCover | null>(null);
  const [template, setTemplate] = useState<TemplateKey>(DEFAULTS.template);
  const [category, setCategory] = useState<TemplateCategory | "all">("all");
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [titleTouched, setTitleTouched] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const busy = stage !== "idle";
  const trimmed = title.trim();
  const titleError = titleTouched && !trimmed ? "Give your notebook a name." : null;

  // Free the local preview URL when it is replaced or the dialog unmounts.
  useEffect(() => () => void (custom && URL.revokeObjectURL(custom.previewUrl)), [custom]);

  function reset() {
    setTitle(DEFAULTS.title);
    setCover(DEFAULTS.cover);
    setCustom(null);
    setTemplate(DEFAULTS.template);
    setCategory("all");
    setError(null);
    setTitleTouched(false);
  }

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file
    if (!file) return;
    if (!isCoverUploadType(file.type)) {
      setError("Use a JPG, PNG, WebP or AVIF image for the cover.");
      return;
    }
    if (file.size > COVER_UPLOAD.maxBytes) {
      setError("Cover images must be 5 MB or smaller.");
      return;
    }
    setError(null);
    setCustom({ file, previewUrl: URL.createObjectURL(file) });
    setCover({ kind: "custom" });
  }

  function removeCustom() {
    setCustom(null);
    if (cover.kind === "custom") setCover(DEFAULTS.cover);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setTitleTouched(true);
    if (!trimmed) {
      nameRef.current?.focus();
      return;
    }
    setError(null);

    try {
      let coverImageKey: string | null = null;
      if (cover.kind === "custom" && custom) {
        setStage("uploading");
        const upload = await requestCoverUpload({ contentType: custom.file.type, size: custom.file.size });
        if (!upload.ok) throw new Error(upload.error);
        const res = await fetch(upload.url, {
          method: "PUT",
          headers: { "content-type": custom.file.type },
          body: custom.file,
        }).catch(() => null);
        if (!res?.ok) throw new Error("The cover image could not be uploaded. Please try again.");
        coverImageKey = upload.key;
      }

      setStage("saving");
      const result = await createNotebook({
        title: trimmed,
        cover: cover.kind === "preset" ? cover.key : DEFAULT_COVER,
        coverImageKey,
        template,
      });
      if (!result.ok) {
        if (result.limit) {
          onOpenChange(false);
          openUpgrade(result.limit);
          return;
        }
        throw new Error(result.error);
      }

      onOpenChange(false);
      reset();
      router.push(`/notebooks/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setStage("idle");
    }
  }

  const previewImage = cover.kind === "custom" ? custom?.previewUrl : null;
  const previewCover = cover.kind === "preset" ? cover.key : DEFAULT_COVER;
  const selectedTemplate = templateInfo(template, byId);
  const visibleCategories =
    category === "all" ? TEMPLATE_CATEGORIES : TEMPLATE_CATEGORIES.filter((c) => c.id === category);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        initialFocus={nameRef}
        showCloseButton={false}
        className="flex h-[min(92svh,820px)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-clip rounded-2xl p-0 shadow-2xl sm:max-w-[calc(100%-2rem)] lg:max-w-6xl"
      >
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
          {/* Header */}
          <header className="flex items-start gap-3 border-b px-5 py-4 sm:px-6">
            <BrandIcon className="size-10 shrink-0 rounded-xl shadow-md shadow-brand/25">
              <NotebookPen className="size-5" />
            </BrandIcon>
            <div className="min-w-0 flex-1 space-y-1">
              <DialogTitle className="text-lg font-semibold tracking-tight">Create a new notebook</DialogTitle>
              <DialogDescription>Name it, dress it up, and pick the page style you&apos;ll write on.</DialogDescription>
            </div>
            <DialogClose
              disabled={busy}
              render={<Button type="button" variant="ghost" size="icon-sm" className="-mt-1 -mr-2" />}
            >
              <X />
              <span className="sr-only">Close</span>
            </DialogClose>
          </header>

          {/* Body: stacks and scrolls as one on small screens; two independently scrolling columns on large. */}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:overflow-hidden">
            {/* Left: name + cover */}
            <section className="flex min-h-0 flex-col border-b lg:border-r lg:border-b-0" aria-label="Name and cover">
              <div className="flex items-center gap-4 px-5 pt-5 pb-4 sm:px-6">
                <CoverArt
                  cover={previewCover}
                  imageUrl={previewImage}
                  className="aspect-[3/4] w-20 shrink-0 shadow-lg shadow-black/15 sm:w-24"
                >
                  <div className="absolute inset-0 flex flex-col justify-between p-2 pl-3">
                    <span className="flex size-6 items-center justify-center rounded-md bg-white/20 text-sm ring-1 ring-white/30 backdrop-blur-sm">
                      {selectedTemplate.emoji}
                    </span>
                    <p className="line-clamp-3 text-[0.7rem] leading-tight font-semibold break-words text-white drop-shadow-sm">
                      {trimmed || "Untitled notebook"}
                    </p>
                  </div>
                </CoverArt>

                <div className="min-w-0 flex-1 space-y-2">
                  <label htmlFor="notebook-name" className="text-sm font-medium">
                    Notebook name
                  </label>
                  <Input
                    ref={nameRef}
                    id="notebook-name"
                    name="title"
                    value={title}
                    maxLength={80}
                    autoComplete="off"
                    placeholder="e.g. Product research"
                    aria-invalid={Boolean(titleError)}
                    aria-describedby="notebook-name-hint"
                    disabled={busy}
                    onChange={(e) => setTitle(e.target.value)}
                    onBlur={() => title && setTitleTouched(true)}
                    className="h-10 rounded-xl px-3 text-base"
                  />
                  <p
                    id="notebook-name-hint"
                    className={cn("text-xs", titleError ? "text-destructive" : "text-muted-foreground")}
                  >
                    {titleError ?? `${title.length}/80 · Uses the ${selectedTemplate.name.toLowerCase()} template`}
                  </p>
                </div>
              </div>

              <SectionHeading
                title="Cover"
                hint="Choose a design or upload your own"
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg"
                    disabled={busy}
                    onClick={() => fileRef.current?.click()}
                  >
                    <ImagePlus data-icon="inline-start" />
                    Upload
                  </Button>
                }
              />
              <input
                ref={fileRef}
                type="file"
                accept={COVER_UPLOAD.types.join(",")}
                className="hidden"
                onChange={onPickFile}
                tabIndex={-1}
              />

              <div className="max-h-80 overflow-y-auto overscroll-contain px-5 pt-1 pb-5 sm:px-6 lg:max-h-none lg:flex-1">
                <div
                  role="radiogroup"
                  aria-label="Notebook cover"
                  className="grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-4"
                >
                  {/* Custom upload tile */}
                  {custom ? (
                    <div className="relative">
                      <OptionTile
                        name="cover"
                        checked={cover.kind === "custom"}
                        onSelect={() => setCover({ kind: "custom" })}
                        label="Your upload"
                        disabled={busy}
                      >
                        <CoverArt cover="indigo" imageUrl={custom.previewUrl} minimal className="aspect-[3/4] w-full" />
                      </OptionTile>
                      <button
                        type="button"
                        onClick={removeCustom}
                        disabled={busy}
                        aria-label="Remove uploaded cover"
                        className="absolute -top-1.5 -left-1.5 z-10 flex size-5 items-center justify-center rounded-full bg-background text-muted-foreground shadow ring-1 ring-border transition-colors hover:text-foreground"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={busy}
                      className="group flex flex-col gap-1.5 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 rounded-l-md rounded-r-2xl border-2 border-dashed border-border bg-muted/40 text-muted-foreground transition-colors group-hover:border-brand-accent/60 group-hover:bg-brand-accent/5 group-hover:text-foreground">
                        <Plus className="size-4" />
                      </span>
                      <span className="truncate px-0.5 text-xs text-muted-foreground">Upload</span>
                    </button>
                  )}

                  {COVER_KEYS.map((key) => (
                    <OptionTile
                      key={key}
                      name="cover"
                      checked={cover.kind === "preset" && cover.key === key}
                      onSelect={() => setCover({ kind: "preset", key })}
                      label={NOTEBOOK_COVERS[key].label}
                      disabled={busy}
                    >
                      <CoverArt cover={key} minimal className="aspect-[3/4] w-full" />
                    </OptionTile>
                  ))}
                </div>
                <p className="mt-4 text-xs text-muted-foreground">
                  Custom covers: JPG, PNG, WebP or AVIF, up to 5 MB. A tall 3:4 image looks best.
                </p>
              </div>
            </section>

            {/* Right: templates */}
            <section className="flex min-h-0 flex-col" aria-label="Page template">
              <SectionHeading title="Page template" hint="New pages in this notebook start from this" className="pt-5" />

              <div className="px-5 pb-3 sm:px-6">
                <div
                  role="group"
                  aria-label="Filter templates by category"
                  className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
                >
                  {[{ id: "all" as const, label: "All" }, ...TEMPLATE_CATEGORIES].map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={category === c.id}
                      onClick={() => setCategory(c.id)}
                      className={cn(
                        "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        category === c.id
                          ? "bg-foreground text-background ring-foreground"
                          : "bg-background text-muted-foreground ring-border hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-[28rem] overflow-y-auto overscroll-contain px-5 pb-6 sm:px-6 lg:max-h-none lg:flex-1">
                <div role="radiogroup" aria-label="Page template" className="space-y-6">
                  {visibleCategories.map((c) => (
                    <div key={c.id}>
                      {category === "all" && (
                        <h4 className="sticky top-0 z-10 -mx-1 mb-2 bg-popover/90 px-1 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase backdrop-blur">
                          {c.label}
                        </h4>
                      )}
                      <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 xl:grid-cols-4">
                        {TEMPLATE_KEYS.filter((k) => PAGE_TEMPLATES[k].category === c.id).map((key) => (
                          <OptionTile
                            key={key}
                            name="template"
                            checked={template === key}
                            onSelect={() => setTemplate(key)}
                            label={PAGE_TEMPLATES[key].name}
                            description={PAGE_TEMPLATES[key].description}
                            disabled={busy}
                            variant="template"
                          >
                            <TemplatePreview template={key} />
                          </OptionTile>
                        ))}
                        {offered
                          .filter((t) => t.category === c.id)
                          .map((t) => {
                            const key = customKey(t.id);
                            return (
                              <OptionTile
                                key={key}
                                name="template"
                                checked={template === key}
                                onSelect={() => setTemplate(key)}
                                label={t.name}
                                description={t.description}
                                disabled={busy}
                                variant="template"
                              >
                                <CustomTemplatePreview spec={t.spec} />
                              </OptionTile>
                            );
                          })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* Footer */}
          <footer className="flex flex-col gap-3 border-t bg-muted/40 px-5 py-3.5 sm:flex-row sm:items-center sm:px-6">
            <div className="min-w-0 flex-1" aria-live="polite">
              {error ? (
                <p className="flex items-start gap-2 text-sm text-destructive">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                  {error}
                </p>
              ) : (
                <p className="truncate text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{trimmed || "Untitled notebook"}</span>
                  {" · "}
                  {cover.kind === "custom" ? "Custom cover" : `${NOTEBOOK_COVERS[cover.key].label} cover`}
                  {" · "}
                  {selectedTemplate.name}
                </p>
              )}
            </div>
            <div className="flex gap-2 sm:justify-end">
              <DialogClose
                disabled={busy}
                render={<Button type="button" variant="outline" size="lg" className="flex-1 rounded-xl px-4 sm:flex-none" />}
              >
                Cancel
              </DialogClose>
              <Button
                type="submit"
                size="lg"
                disabled={busy}
                className="flex-1 rounded-xl bg-brand px-4 text-brand-foreground shadow-md shadow-brand/25 hover:opacity-95 sm:flex-none"
              >
                {busy ? <Spinner data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
                {stage === "uploading" ? "Uploading cover…" : stage === "saving" ? "Creating…" : "Create notebook"}
              </Button>
            </div>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Pieces                                                                     */
/* -------------------------------------------------------------------------- */

function SectionHeading({
  title,
  hint,
  action,
  className,
}: {
  title: string;
  hint: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-end justify-between gap-3 px-5 pb-3 sm:px-6", className)}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="truncate text-xs text-muted-foreground">{hint}</p>
      </div>
      {action}
    </div>
  );
}

/** A selectable tile backed by a native radio, so arrow keys and screen readers work for free. */
function OptionTile({
  name,
  checked,
  onSelect,
  label,
  description,
  disabled,
  variant = "cover",
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  label: string;
  description?: string;
  disabled?: boolean;
  variant?: "cover" | "template";
  children: React.ReactNode;
}) {
  return (
    <label className={cn("group relative flex cursor-pointer flex-col gap-1.5", disabled && "cursor-not-allowed opacity-60")}>
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onSelect}
        disabled={disabled}
        className="peer sr-only"
      />
      <span
        className={cn(
          "relative block rounded-xl p-1 ring-2 ring-transparent transition-all duration-200",
          "group-hover:ring-border peer-focus-visible:ring-ring/60",
          checked && "bg-brand-accent/5 ring-brand-accent!",
          variant === "template" && "bg-muted/50 p-2",
        )}
      >
        <span
          className={cn(
            "block transition-transform duration-200",
            checked ? "scale-[0.97]" : "group-hover:-translate-y-0.5",
          )}
        >
          {children}
        </span>
        <BrandIcon
          className={cn(
            "absolute top-2 right-2 size-5 rounded-full shadow-md ring-2 ring-background transition-all duration-200",
            checked ? "scale-100 opacity-100" : "scale-50 opacity-0",
          )}
        >
          <Check className="size-3" strokeWidth={3} />
        </BrandIcon>
      </span>
      <span className="min-w-0 px-0.5">
        <span className={cn("block truncate text-xs", checked ? "font-semibold text-foreground" : "text-muted-foreground", variant === "template" && "text-sm")}>
          {label}
        </span>
        {description && <span className="block truncate text-xs text-muted-foreground">{description}</span>}
      </span>
    </label>
  );
}
