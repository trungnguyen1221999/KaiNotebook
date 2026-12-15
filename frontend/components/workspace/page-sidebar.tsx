"use client";

import { useEffect, useRef } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  Copy01Icon,
  Delete02Icon,
  FileAddIcon,
  LayoutTemplate,
  MoreVerticalIcon,
} from "@hugeicons/core-free-icons";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageThumbnail } from "@/components/workspace/page-thumbnail";
import type { WorkspacePage } from "@/components/workspace/types";
import type { PageElement } from "@/lib/notebooks/elements";
import { useCustomTemplates } from "@/components/templates/custom-templates-context";
import { PAGE_TEMPLATES, TEMPLATE_CATEGORIES, TEMPLATE_KEYS, customIdOf, customKey, isCustomKey, templateInfo, type TemplateKey } from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

const NO_ELEMENTS: PageElement[] = [];

type PageSidebarProps = {
  open: boolean;
  pages: WorkspacePage[];
  /** Each page's elements, for the live thumbnails. */
  elementsByPage: ReadonlyMap<string, PageElement[]>;
  activeId: string;
  onSelect: (id: string) => void;
  onAddAfter: (id?: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onChangeTemplate: (id: string, template: TemplateKey) => void;
  onClose: () => void;
  /** View-only access: no page menus or "Add page". */
  readOnly?: boolean;
};

export function PageSidebar({ open, pages, elementsByPage, activeId, onSelect, onAddAfter, onDuplicate, onDelete, onChangeTemplate, onClose, readOnly = false }: PageSidebarProps) {
  const activeRef = useRef<HTMLDivElement>(null);
  const { byId: customTemplates } = useCustomTemplates();

  // Keep the current page's thumbnail in view as the workspace scrolls.
  useEffect(() => {
    if (open) activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeId, open]);

  return (
    <>
      {/* Mobile scrim */}
      <div
        aria-hidden
        onClick={onClose}
        className={cn(
          "absolute inset-0 z-20 bg-black/20 backdrop-blur-[1px] transition-opacity duration-300 md:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      <aside
        aria-label="Pages"
        inert={!open}
        className={cn(
          "z-20 shrink-0 overflow-hidden border-r bg-background transition-[width,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          "absolute inset-y-0 left-0 w-44 md:relative",
          open ? "translate-x-0 md:w-44" : "-translate-x-full md:w-0 md:translate-x-0 md:border-r-0",
        )}
      >
        <div className="flex h-full w-44 flex-col">
          <div className="flex h-11 shrink-0 items-center justify-between px-4">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Pages</p>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
              {pages.length}
            </span>
          </div>

          <ol className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-1 pb-4 [scrollbar-width:thin]">
            {pages.map((page, i) => {
              const active = page.id === activeId;
              return (
                <li key={page.id}>
                  <div ref={active ? activeRef : undefined} className="group relative flex gap-2.5">
                    <span
                      className={cn(
                        "w-5 shrink-0 pt-1 text-right text-xs tabular-nums transition-colors",
                        active ? "font-semibold text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {i + 1}
                    </span>
                    <div className="relative min-w-0 flex-1">
                      <PageThumbnail page={page} elements={elementsByPage.get(page.id) ?? NO_ELEMENTS} className="rounded-lg" />
                      {/* Click target sits over the thumbnail so the copied elements never nest inside a button. */}
                      <button
                        type="button"
                        onClick={() => onSelect(page.id)}
                        aria-current={active ? "page" : undefined}
                        aria-label={`Page ${i + 1}, ${templateInfo(page.template, customTemplates).name}`}
                        className={cn(
                          "absolute inset-0 rounded-lg outline-none ring-offset-2 ring-offset-background transition-all duration-200 focus-visible:ring-3 focus-visible:ring-ring/50",
                          active ? "ring-2 ring-brand-accent" : "ring-1 ring-border hover:ring-2 hover:ring-zinc-300 dark:hover:ring-zinc-600",
                        )}
                      />
                    </div>

                    {!readOnly && <PageMenu
                      index={i}
                      page={page}
                      canDelete={pages.length > 1}
                      onAddAfter={() => onAddAfter(page.id)}
                      onDuplicate={() => onDuplicate(page.id)}
                      onDelete={() => onDelete(page.id)}
                      onChangeTemplate={(t) => onChangeTemplate(page.id, t)}
                    />}
                  </div>
                </li>
              );
            })}
          </ol>

          {!readOnly && <div className="shrink-0 border-t p-3">
            <button
              type="button"
              onClick={() => onAddAfter()}
              className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-dashed text-sm font-medium text-muted-foreground transition-colors outline-none hover:border-brand-accent/60 hover:bg-brand-accent/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <HugeiconsIcon icon={Add01Icon} size={16} strokeWidth={2} />
              Add page
            </button>
          </div>}
        </div>
      </aside>
    </>
  );
}

function PageMenu({
  index,
  page,
  canDelete,
  onAddAfter,
  onDuplicate,
  onDelete,
  onChangeTemplate,
}: {
  index: number;
  page: WorkspacePage;
  canDelete: boolean;
  onAddAfter: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onChangeTemplate: (template: TemplateKey) => void;
}) {
  const { byId, offered } = useCustomTemplates();
  // The templates on offer, and the one this page has even if an admin has stopped offering it, so the page's own choice is always listed.
  const used = isCustomKey(page.template) ? byId[customIdOf(page.template)] : undefined;
  const customs = [...offered, ...(used && !offered.some((t) => t.id === used.id) ? [used] : [])];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Options for page ${index + 1}`}
        className={cn(
          "absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-md bg-background/90 text-muted-foreground shadow-sm ring-1 ring-border backdrop-blur transition-all outline-none",
          "hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:text-foreground",
          "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:data-popup-open:opacity-100",
        )}
      >
        <HugeiconsIcon icon={MoreVerticalIcon} size={16} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="right" sideOffset={6} className="w-52">
        <DropdownMenuItem onClick={onAddAfter}>
          <HugeiconsIcon icon={FileAddIcon} strokeWidth={1.75} />
          Add page after
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onDuplicate}>
          <HugeiconsIcon icon={Copy01Icon} strokeWidth={1.75} />
          Duplicate
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <HugeiconsIcon icon={LayoutTemplate} strokeWidth={1.75} />
            Change template
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-96 w-56 overflow-y-auto">
            <DropdownMenuRadioGroup value={page.template} onValueChange={(v) => onChangeTemplate(v as TemplateKey)}>
              {TEMPLATE_CATEGORIES.map((c, ci) => (
                <DropdownMenuGroup key={c.id}>
                  {ci > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel>{c.label}</DropdownMenuLabel>
                  {TEMPLATE_KEYS.filter((k) => PAGE_TEMPLATES[k].category === c.id).map((k) => (
                    <DropdownMenuRadioItem key={k} value={k}>
                      <span aria-hidden>{PAGE_TEMPLATES[k].emoji}</span>
                      {PAGE_TEMPLATES[k].name}
                    </DropdownMenuRadioItem>
                  ))}
                  {customs
                    .filter((t) => t.category === c.id)
                    .map((t) => (
                      <DropdownMenuRadioItem key={t.id} value={customKey(t.id)}>
                        <span aria-hidden>{t.emoji}</span>
                        {t.name}
                      </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuGroup>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" disabled={!canDelete} onClick={onDelete}>
          <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.75} />
          Delete page
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
