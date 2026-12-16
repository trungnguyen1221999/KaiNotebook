import type { MeasuredZone, Slot } from "@/components/workspace/template-zones";
import { WEEKDAYS, customGuide } from "@/lib/notebooks/template-guides";
import type { CustomTemplate, TemplateZone } from "@/lib/notebooks/templates";

/**
 * Where an admin-made template's writing areas are on the page. A built-in template's areas are measured from a hidden render of its paper;
 * an admin-made one states them as numbers, so they are worked out here with no browser needed.
 */

/** The name a row or cell goes by when an entry's leading text names it: an hour, a weekday or a day of the month. */
export function slotKeyOf(zone: Pick<TemplateZone, "keys" | "firstKey">, index: number): string {
  switch (zone.keys) {
    case "Hours":
      return String(zone.firstKey + index);
    case "Weekdays":
      return WEEKDAYS[index] ?? String(index + 1);
    default:
      return String(index + 1);
  }
}

/** The rows or cells of one area, in reading order. A flow, a field or a box is one slot, the whole area. */
export function slotsOf(zone: TemplateZone): Slot[] {
  const base = { inset: zone.inset, top: zone.top };
  if (zone.kind === "Flow" || zone.kind === "Field" || zone.kind === "Box") {
    return [{ key: "1", x: zone.x, y: zone.y, w: zone.width, h: zone.height, rule: zone.sit === "Line" ? zone.rule : undefined, ...base }];
  }

  if (zone.kind === "Spots") return zone.spots.map((s) => ({ key: s.key, x: s.x, y: s.y, w: s.width, h: s.height, ...base }));

  if (zone.kind === "Rows") {
    const h = zone.height / zone.count;
    return Array.from({ length: zone.count }, (_, i) => ({ key: slotKeyOf(zone, i), x: zone.x, y: zone.y + i * h, w: zone.width, h, ...base }));
  }

  const rows = Math.ceil(zone.count / zone.columns);
  const w = (zone.width - zone.gap * (zone.columns - 1)) / zone.columns;
  const h = (zone.height - zone.gap * (rows - 1)) / rows;
  return Array.from({ length: zone.count }, (_, i) => ({
    key: slotKeyOf(zone, i),
    x: zone.x + (i % zone.columns) * (w + zone.gap),
    y: zone.y + Math.floor(i / zone.columns) * (h + zone.gap),
    w,
    h,
    ...base,
  }));
}

/** An admin-made template's writing areas in page pixels, with the definitions the placement engine needs. */
export function customZones(template: CustomTemplate): MeasuredZone[] {
  const defs = customGuide(template).zones;
  return template.spec.zones.map((zone, i) => ({
    def: defs[i],
    slots: slotsOf(zone),
    // A table's printed columns are only used by rows that hold its entries one per row.
    cols: zone.kind === "Rows" ? zone.tableColumns.map((c) => ({ key: c.key, x: c.x, w: c.width })) : [],
  }));
}
