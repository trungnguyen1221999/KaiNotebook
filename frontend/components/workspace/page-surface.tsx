"use client";

import { type CSSProperties } from "react";

import { CustomPaper } from "@/components/templates/custom-paper";
import { useCustomTemplates } from "@/components/templates/custom-templates-context";
import { paperClass } from "@/components/templates/paper-colors";
import type { SlotEditor } from "@/components/templates/slot-editing";
import type { PageSlot } from "@/lib/notebooks/elements";
import { templateFor, type TemplateKey, type TemplateSpec } from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

export type { SlotEditor };

/**
 * Full-size page backgrounds, drawn at a fixed 816×1056 (US Letter at 96 dpi, close to the 3:4 of the thumbnails). The workspace scales the
 * page with CSS zoom, so everything here uses plain pixel sizes.
 *
 * What a page looks like is the data of its template (see `CustomPaper`): built-in or admin-made, they are drawn the same way. A few templates
 * (Brainstorm bubbles, Idea journal cards) have parts the user can rename (double-click), remove or drag; the edits are kept by the backend
 * and arrive as `slots`, keyed like the template's named parts ("ideas:2").
 */

export const PAGE_WIDTH = 816;
export const PAGE_HEIGHT = 1056;

/**
 * Printed labels that hide while an element filling them is on the page (elements carry the matching `data-fill`): the template's sections
 * marked as placeholders, one for each box.
 */
function placeholderCss(spec: TemplateSpec): string {
  const keys = spec.zones
    .filter((z) => z.placeholder)
    .flatMap((z) => (z.kind === "Cells" ? Array.from({ length: z.count }, (_, i) => `${z.id}:${i + 1}`) : z.kind === "Spots" ? z.spots.map((s) => `${z.id}:${s.key}`) : [z.id]));
  return keys.map((k) => `[data-surface]:has([data-fill="${k}"]) [data-placeholder="${k}"]{visibility:hidden}`).join("");
}

/** The paper for one notebook page, drawn from its template's data. A template that isn't known (yet) reads as a plain page, so one that can't be loaded never breaks the notebook. */
export function PageSurface({
  template,
  slots,
  editor,
  className,
  style,
  children,
}: {
  template: TemplateKey;
  /** The user's edits to the template's named parts, kept by the backend. */
  slots?: Record<string, PageSlot>;
  /** Set to make those parts editable; leave out for thumbnails, exports and read-only pages. */
  editor?: SlotEditor;
  className?: string;
  style?: CSSProperties;
  children?: React.ReactNode;
}) {
  const { byId } = useCustomTemplates();
  const spec = templateFor(template, byId)?.spec;
  const css = spec ? placeholderCss(spec) : "";

  return (
    <div data-surface={template} className={cn("relative overflow-hidden bg-white select-none", paperClass(spec), className)} style={{ ...style, width: PAGE_WIDTH, height: PAGE_HEIGHT }}>
      {css && <style>{css}</style>}
      {spec && <CustomPaper spec={spec} slots={slots} editor={editor} />}
      {children}
    </div>
  );
}
