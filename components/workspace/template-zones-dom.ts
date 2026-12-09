import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { PageSurface } from "@/components/workspace/page-surface";
import { registerZoneMeasurer, type MeasuredZone, type Rect, type Slot } from "@/components/workspace/template-zones";
import { TEMPLATE_GUIDES } from "@/lib/notebooks/template-guides";
import type { PageTemplate } from "@/lib/notebooks/templates";

/**
 * Browser-only half of template-aware placement: measures a template's
 * writing areas from a hidden render of its page surface (`data-zone` /
 * `data-slot` attributes). Imported by the workspace for its side effect;
 * kept apart so the placement engine also runs on the server (scheduled runs).
 */

const num = (el: Element | null | undefined, attr: string) => {
  const v = el?.getAttribute(attr);
  return v == null || v === "" ? undefined : Number(v);
};

function measure(template: PageTemplate): { zones: MeasuredZone[]; final: boolean } | null {
  if (typeof document === "undefined") return null;
  const guide = TEMPLATE_GUIDES[template];

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", left: "-20000px", top: "0", visibility: "hidden", pointerEvents: "none", contain: "layout" });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(createElement(PageSurface, { template })));
    const surface = host.querySelector("[data-surface]");
    if (!surface) return null;
    const origin = surface.getBoundingClientRect();
    const rel = (el: Element): Rect => {
      const r = el.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    };

    const zones: MeasuredZone[] = [];
    for (const def of guide.zones) {
      const zoneEl = surface.querySelector(`[data-zone="${def.id}"]`);
      const slotEls = [
        ...(zoneEl ? [...zoneEl.querySelectorAll("[data-slot]")].filter((s) => s.closest("[data-zone]") === zoneEl) : []),
        ...surface.querySelectorAll(`[data-zone-slot="${def.id}"]`),
      ];
      const sources = slotEls.length ? slotEls : zoneEl ? [zoneEl] : [];
      if (!sources.length) continue;
      const slots = sources.map((s, i): Slot => {
        let r = rel(s);
        // A bare timeline tick: write under it.
        if (r.h < 4) r = { x: r.x - 12, y: r.y, w: r.w + 24, h: 44 };
        return {
          ...r,
          key: s.getAttribute("data-slot") ?? String(i + 1),
          rule: num(s, "data-rule") ?? num(zoneEl, "data-rule"),
          inset: num(s, "data-inset") ?? num(zoneEl, "data-inset") ?? 0,
          top: num(s, "data-top") ?? num(zoneEl, "data-top") ?? 0,
        };
      });
      const cols = [...surface.querySelectorAll("[data-col]")].map((c) => ({ key: c.getAttribute("data-col")!, ...rel(c) }));
      zones.push({ def, slots, cols: def.kind === "rows" && def.sit === "middle" ? cols : [] });
    }
    return { zones, final: document.fonts?.status !== "loading" };
  } finally {
    root.unmount();
    host.remove();
  }
}

registerZoneMeasurer(measure);
