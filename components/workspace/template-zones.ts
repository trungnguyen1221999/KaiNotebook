import {
  TEXT_SIZES,
  bounds,
  listFontSize,
  seatMetrics,
  textFontSize,
  wrapSize,
  type ElementOf,
  type PageElement,
  type TextSize,
} from "@/lib/notebooks/elements";
import { derivedId } from "@/lib/notebooks/diagram";
import { TEMPLATE_GUIDES, WEEKDAYS, weekdayOf, type ZoneDef } from "@/lib/notebooks/template-guides";
import type { PageTemplate } from "@/lib/notebooks/templates";

/**
 * Template-aware placement. Each template's writing areas are measured once
 * from a hidden render of its page surface (`data-zone` / `data-slot`
 * attributes), then content is written into them the way a person would:
 * on the lines, in the right section, one entry per row or card.
 */

export type Rect = { x: number; y: number; w: number; h: number };

export type Slot = Rect & { key: string; rule?: number; inset: number; top: number };
export type MeasuredZone = { def: ZoneDef; slots: Slot[]; cols: { key: string; x: number; w: number }[] };

/* -------------------------------------------------------------------------- */
/* Measuring                                                                  */
/* -------------------------------------------------------------------------- */

const cache = new Map<PageTemplate, MeasuredZone[]>();

/**
 * Measures a template's zones from a hidden render of its page surface. It
 * needs the DOM, so the browser registers it (see `template-zones-dom.ts`);
 * on the server none is registered and zoned content falls back to free space.
 */
type ZoneMeasurer = (template: PageTemplate) => { zones: MeasuredZone[]; final: boolean } | null;
let measurer: ZoneMeasurer | null = null;

export function registerZoneMeasurer(fn: ZoneMeasurer) {
  measurer = fn;
}

/** The template's zones in page pixels, or null outside the browser. */
export function templateZones(template: PageTemplate): MeasuredZone[] | null {
  const guide = TEMPLATE_GUIDES[template];
  if (!guide.zones.length) return [];
  const hit = cache.get(template);
  if (hit) return hit;
  const measured = measurer?.(template);
  if (!measured) return null;
  // Fonts change label heights; only keep measurements taken with the real ones.
  if (measured.final) cache.set(template, measured.zones);
  return measured.zones;
}

/* -------------------------------------------------------------------------- */
/* Keys: which row or cell an entry's leading text names                       */
/* -------------------------------------------------------------------------- */

const SEP = String.raw`\s*(?:[:\-–—|.)]\s*|\s+)`;

/** "9 am: Standup", "14:00 – Review", "9–10 Deep work" → hour 9 / 14, rest of the text. */
export function parseHour(text: string): { key: string; rest: string } | null {
  const m = new RegExp(
    String.raw`^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?:\s*(?:-|–|—|to)\s*\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?)?` + SEP,
    "i",
  ).exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const mer = m[3]?.toLowerCase().replace(/\./g, "");
  if (h > 23) return null;
  if (mer === "pm" && h < 12) h += 12;
  if (mer === "am" && h === 12) h = 0;
  // No am/pm: read small numbers as the daytime hour the planner shows.
  if (!mer && h < 7 && h + 12 <= 21) h += 12;
  const rest = text.slice(m[0].length).trim();
  // Keep the minutes when they matter, since the row only prints the hour.
  return { key: String(h), rest: m[2] && m[2] !== "00" ? `${m[1]}:${m[2]} ${rest}` : rest };
}

function parseKey(def: ZoneDef, text: string): { key: string; rest: string } | null {
  switch (def.keys) {
    case "hours":
      return parseHour(text);
    case "weekdays": {
      const m = new RegExp(String.raw`^\s*([A-Za-z]{3,9})\.?` + SEP, "i").exec(text);
      const day = m && weekdayOf(m[1]);
      return day ? { key: day, rest: text.slice(m[0].length).trim() } : null;
    }
    case "days": {
      const m = new RegExp(String.raw`^\s*(?:day\s*|[A-Za-z]{3,9}\.?\s+)?(\d{1,2})(?:st|nd|rd|th)?` + SEP, "i").exec(text);
      return m && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? { key: String(Number(m[1])), rest: text.slice(m[0].length).trim() } : null;
    }
    default:
      return null;
  }
}

const slotKey = (def: ZoneDef, key: string) => (def.keys === "weekdays" ? (weekdayOf(key) ?? key) : key);

/* -------------------------------------------------------------------------- */
/* Placement                                                                  */
/* -------------------------------------------------------------------------- */

export type ZoneDraft = { el: PageElement; zone?: string; slot?: string };

type SlotState = { cursor: number; used: boolean };
type PageState = { pageId: string; slots: Map<string, SlotState[]>; groups: Map<string, number> };

export type ZonePlacementInput = {
  template: PageTemplate;
  pageId: string;
  drafts: ZoneDraft[];
  /** Boxes already on a page. */
  occupied: (pageId: string) => Rect[];
  /** Id of the page to continue on after `pageId`, creating it if needed. */
  nextPage: (pageId: string) => string;
  /** The next z-index on a page. */
  nextZ: (pageId: string) => number;
  /** Height of an element that is not seated on rules. */
  estimate: (el: PageElement, w: number) => number;
};

export type ZonePlacementResult = { placed: PageElement[]; /** Drafts the template has no place for. */ rest: ZoneDraft[] };

const SIZES: TextSize[] = ["sm", "md", "lg"];
const clampSize = (size: TextSize, max: TextSize = "lg") => SIZES[Math.min(SIZES.indexOf(size), SIZES.indexOf(max))];

/** Element types that are written into a template's areas; the rest float in free space. */
const WRITTEN = new Set(["text", "list", "table", "code", "equation"]);

function wrapLines(text: string, w: number, fontSize: number) {
  const perLine = Math.max(8, Math.floor((w - 12) / (fontSize * 0.5)));
  return text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
}

const isHeading = (el: PageElement) => el.type === "text" && (el.data.size === "lg" || el.data.color === "violet");

const overlapsSlot = (r: Rect, s: Rect) => r.x < s.x + s.w - 2 && s.x < r.x + r.w - 2 && r.y < s.y + s.h - 2 && s.y < r.y + r.h - 2;

const snapUp = (y: number, origin: number, rule: number) => origin + Math.max(0, Math.ceil((y - origin - 0.5) / rule)) * rule;

export function placeInZones(input: ZonePlacementInput): ZonePlacementResult {
  const zones = templateZones(input.template);
  if (!zones?.length) return { placed: [], rest: input.drafts };
  const guide = TEMPLATE_GUIDES[input.template];
  const byId = new Map(zones.map((z) => [z.def.id, z]));
  const placed: PageElement[] = [];
  const rest: ZoneDraft[] = [];
  const states = new Map<string, PageState>();
  // Ids derive from the input, so re-applying the same run on a newer doc gives the same elements.
  const seed = input.drafts[0]?.el.id ?? input.pageId;
  let seq = 0;
  const newId = () => derivedId(seed, `zone:${seq++}`);

  const stateOf = (pageId: string): PageState => {
    let st = states.get(pageId);
    if (st) return st;
    const taken = input.occupied(pageId);
    const slots = new Map<string, SlotState[]>();
    for (const z of zones) {
      slots.set(
        z.def.id,
        z.slots.map((s) => {
          const hits = taken.filter((r) => overlapsSlot(r, s));
          const bottom = Math.max(s.y + s.top, ...hits.map((r) => r.y + r.h));
          return { used: hits.length > 0, cursor: s.rule ? snapUp(bottom, s.y, s.rule) : bottom + (hits.length ? 6 : 0) };
        }),
      );
    }
    st = { pageId, slots, groups: new Map() };
    states.set(pageId, st);
    return st;
  };

  const put = (st: PageState, el: PageElement) => {
    const out = { ...el, pageId: st.pageId, z: input.nextZ(st.pageId) } as PageElement;
    placed.push(out);
    return out;
  };

  /** A text element sized and seated for a slot. */
  const seatText = (el: ElementOf<"text">, text: string, width: number, def: ZoneDef, extra: Partial<ElementOf<"text">["data"]> = {}): ElementOf<"text"> => ({
    ...el,
    id: el.id,
    w: width,
    data: {
      ...el.data,
      text,
      size: clampSize(el.data.size, def.maxSize),
      ...(def.center ? { align: "center" as const } : {}),
      ...(def.inverse ? { inverse: true } : {}),
      ...extra,
    },
  });

  const heightOf = (el: PageElement): number => {
    const w = Math.abs(el.w);
    if (el.type === "text") {
      const fs = textFontSize(el.data);
      const m = seatMetrics(el.data, fs);
      return m ? wrapLines(el.data.text, w, wrapSize(el.data, fs)) * m.pitch : input.estimate(el, w);
    }
    if (el.type === "list") {
      const fs = listFontSize(el.data);
      const m = seatMetrics(el.data, fs);
      return m ? el.data.items.reduce((h, it) => h + wrapLines(it.text, w - 36, wrapSize(el.data, fs)) * m.pitch, 0) : input.estimate(el, w);
    }
    return input.estimate(el, w);
  };

  /* ---- flow: stack on the rules, splitting at paragraph or item boundaries ---- */

  /** Writes into a ruled area. Returns what did not fit, or null when everything did. */
  const writeFlow = (st: PageState, z: MeasuredZone, slotIndex: number, el: PageElement): PageElement | null => {
    const s = z.slots[slotIndex];
    const state = st.slots.get(z.def.id)![slotIndex];
    const rule = s.rule ?? 0;
    const x = s.x + s.inset;
    const width = s.w - s.inset;
    const bottom = s.y + s.h + 2;
    const empty = !state.used;
    let y = state.cursor;
    if (rule && isHeading(el) && !empty) y += rule;

    if (el.type === "text") {
      const sized = seatText(el, el.data.text, width, z.def, rule ? { rule, sit: "line" } : {});
      const paragraphs = sized.data.text.split(/\n{2,}/);
      // Write paragraph by paragraph so a long text can continue in the next area.
      let i = 0;
      while (i < paragraphs.length) {
        let n = paragraphs.length - i;
        const make = (k: number) => ({ ...sized, id: i === 0 ? sized.id : newId(), data: { ...sized.data, text: paragraphs.slice(i, i + k).join("\n\n") } });
        while (n > 0 && y + heightOf(make(n)) > bottom) n--;
        if (n === 0) {
          // A single paragraph taller than an empty area still goes in.
          if (state.used || y > state.cursor + rule) break;
          n = 1;
        }
        const piece = make(n);
        const h = heightOf(piece);
        put(st, { ...piece, x, y, h });
        state.used = true;
        y = rule ? snapUp(y + h, s.y, rule) : y + h + 8;
        state.cursor = y;
        i += n;
        if (rule && i < paragraphs.length) y += rule;
      }
      return i < paragraphs.length ? ({ ...sized, id: newId(), data: { ...sized.data, text: paragraphs.slice(i).join("\n\n") } } as PageElement) : null;
    }

    if (el.type === "list") {
      const seated: ElementOf<"list"> = { ...el, w: width, data: { ...el.data, ...(rule ? { rule, sit: "line" as const } : {}) } };
      let n = seated.data.items.length;
      const make = (k: number) => ({ ...seated, data: { ...seated.data, items: seated.data.items.slice(0, k) } });
      while (n > 0 && y + heightOf(make(n)) > bottom) n--;
      if (n === 0) {
        if (state.used) return el;
        n = 1;
      }
      const piece = make(n);
      const h = heightOf(piece);
      put(st, { ...piece, x, y, h });
      state.used = true;
      state.cursor = rule ? snapUp(y + h, s.y, rule) : y + h + 8;
      return n < seated.data.items.length ? ({ ...seated, id: newId(), data: { ...seated.data, items: seated.data.items.slice(n) } } as PageElement) : null;
    }

    // Tables, code, equations: start on a line, keep their own height.
    const w = Math.min(Math.abs(el.w), width);
    const h = heightOf({ ...el, w } as PageElement);
    if (y + h > bottom && state.used) return el;
    put(st, { ...el, x, y, w, h } as PageElement);
    state.used = true;
    state.cursor = rule ? snapUp(y + h + 4, s.y, rule) : y + h + 8;
    return null;
  };

  /* ---- field: one line ---- */

  const writeField = (st: PageState, z: MeasuredZone, el: PageElement): PageElement | null => {
    const s = z.slots[0];
    const state = st.slots.get(z.def.id)![0];
    if (state.used || el.type !== "text") return el;
    const text = el.data.text.replace(/\s+/g, " ").trim();
    // The largest size that keeps it on the line.
    let size = clampSize(el.data.size === "sm" ? "sm" : "lg", z.def.maxSize);
    while (size !== "sm" && text.length * TEXT_SIZES[size] * 0.52 > s.w - 12) size = SIZES[SIZES.indexOf(size) - 1];
    const seated = seatText(el, text, s.w, { ...z.def, maxSize: "lg" }, { size, color: "ink", rule: s.rule ?? 36, sit: "line" });
    put(st, { ...seated, x: s.x, y: s.y, h: heightOf(seated) });
    state.used = true;
    return null;
  };

  /* ---- entries for rows and cells ---- */

  type Entry = { text: string; checked?: boolean; key?: string; cells?: string[] };

  const entriesOf = (z: MeasuredZone, el: PageElement): Entry[] => {
    const withKey = (text: string, checked?: boolean): Entry => {
      const k = parseKey(z.def, text);
      return k ? { text: k.rest || text, key: k.key, checked } : { text, checked };
    };
    if (el.type === "list") return el.data.items.map((it) => withKey(it.text.trim(), it.checked));
    if (el.type === "text") return el.data.text.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => withKey(l));
    if (el.type === "table") {
      const [head, ...body] = el.data.rows;
      if (!z.cols.length) return [...(body.length ? body : [head])].map((r) => withKey(r.filter(Boolean).join(" — ")));
      // Match the table's columns to the printed ones by name, falling back to position.
      const alias: Record<string, string[]> = {
        idea: ["idea", "title", "topic", "content", "post", "video", "name"],
        platform: ["platform", "channel", "where", "network"],
        due: ["due", "date", "deadline", "publish", "when"],
        status: ["status", "stage", "state", "progress"],
      };
      const lower = head.map((h) => h.toLowerCase().trim());
      const map = z.cols.map((c, i) => {
        const found = lower.findIndex((h) => (alias[c.key] ?? [c.key]).some((a) => h.includes(a)));
        return found >= 0 ? found : lower.some((h) => Object.values(alias).flat().some((a) => h.includes(a))) ? -1 : i;
      });
      const matched = map.some((m) => m >= 0 && lower[m] && Object.values(alias).flat().some((a) => lower[m].includes(a)));
      const rows = matched ? body : el.data.rows;
      return rows.map((r) => ({ text: r[0] ?? "", cells: map.map((m) => (m >= 0 ? (r[m] ?? "") : "")) }));
    }
    if (el.type === "code") return [{ text: el.data.code }];
    if (el.type === "equation") return [{ text: el.data.latex }];
    return [];
  };

  const textEl = (pageId: string, text: string, size: TextSize, extra: Partial<ElementOf<"text">["data"]> = {}): ElementOf<"text"> => ({
    id: newId(),
    pageId,
    type: "text",
    x: 0,
    y: 0,
    w: 100,
    h: 24,
    z: 0,
    data: { text, color: "ink", size, ...extra },
  });

  /* ---- rows: one entry per printed row ---- */

  const writeRows = (st: PageState, z: MeasuredZone, el: PageElement, wantKey?: string): PageElement | null => {
    const rows = z.slots;
    const used = st.slots.get(z.def.id)!;
    const def = z.def;
    const rowIndex = (key: string | undefined) => (key ? rows.findIndex((r) => r.key === key) : -1);
    const firstFree = (from = 0) => used.findIndex((u, i) => i >= from && !u.used);
    const entries = entriesOf(z, el).map((e) => (wantKey && !e.key ? { ...e, key: wantKey } : e));
    const left: Entry[] = [];

    // A checklist over printed checkboxes: one list whose boxes cover them.
    if (def.marker === "check" && (el.type === "list" || el.type === "text")) {
      const start = firstFree();
      if (start < 0) return el;
      let end = start;
      while (end < rows.length && !used[end].used) end++;
      const fit = entries.slice(0, end - start);
      const r = rows[start];
      const list: ElementOf<"list"> = {
        id: el.id,
        pageId: st.pageId,
        type: "list",
        x: r.x - 5,
        y: r.y,
        w: r.w + 5,
        h: r.h * fit.length,
        z: 0,
        data: { style: "check", items: fit.map((e) => ({ id: newId(), text: e.text, checked: !!e.checked })), rule: r.h, sit: "row" },
      };
      put(st, list);
      for (let i = start; i < start + fit.length; i++) used[i].used = true;
      left.push(...entries.slice(fit.length));
    } else {
      for (const e of entries) {
        let i = rowIndex(e.key);
        if (i >= 0 && used[i].used) i = firstFree(i);
        if (i < 0) i = firstFree();
        if (i < 0) {
          left.push(e);
          continue;
        }
        const r = rows[i];
        if (e.cells && z.cols.length) {
          // A printed table row: one text per column.
          let tallest = 0;
          const texts = z.cols.map((c, ci) => {
            const t = textEl(st.pageId, e.cells![ci] ?? "", ci === 0 ? clampSize("md", def.maxSize) : "sm");
            t.x = c.x - 4;
            t.w = c.w + (ci === z.cols.length - 1 ? 0 : 8);
            t.h = input.estimate(t, t.w);
            tallest = Math.max(tallest, t.h);
            return t;
          });
          for (const t of texts) if (t.data.text.trim()) put(st, { ...t, y: r.y + Math.max(0, (r.h - t.h) / 2) });
          used[i].used = true;
          void tallest;
          continue;
        }
        const base = textEl(st.pageId, e.text, clampSize("md", def.maxSize));
        const w = r.w - r.inset;
        if (def.sit === "row") {
          const t = { ...base, w, data: { ...base.data, rule: r.h, sit: "row" as const } };
          const h = heightOf(t);
          put(st, { ...t, x: r.x + r.inset - 4, y: r.y, h });
          for (let k = i; k < Math.min(rows.length, i + Math.max(1, Math.round(h / r.h))); k++) used[k].used = true;
        } else {
          const t = { ...base, w };
          const h = input.estimate(t, w);
          const y = def.sit === "middle" ? r.y + Math.max(0, (r.h - h) / 2) : r.y + r.top - 4;
          put(st, { ...t, x: r.x + r.inset - 4, y, h });
          // A wrapped entry also takes the rows it runs into.
          let k = i;
          while (k < rows.length && rows[k].y < y + h - 4) used[k++].used = true;
        }
      }
    }
    if (!left.length) return null;
    return {
      ...el,
      id: newId(),
      type: "list",
      data: { style: def.marker === "check" ? "check" : "bullet", items: left.map((e) => ({ id: newId(), text: e.key && def.keys === "hours" ? `${e.key}:00 ${e.text}` : e.text })) },
    } as PageElement;
  };

  /* ---- cells: separate boxes ---- */

  const writeCells = (st: PageState, z: MeasuredZone, el: PageElement, slot?: string): PageElement | null => {
    const cells = z.slots;
    const states = st.slots.get(z.def.id)!;
    const def = z.def;
    const free = () => states.findIndex((s) => !s.used);
    const cellFor = (key: string | undefined): number => {
      if (key?.startsWith("#")) {
        const known = st.groups.get(`${def.id}${key}`);
        if (known !== undefined) return known;
        const i = free();
        if (i >= 0) st.groups.set(`${def.id}${key}`, i);
        return i;
      }
      if (key) {
        const i = cells.findIndex((c) => c.key.toLowerCase() === slotKey(def, key).toLowerCase());
        if (i >= 0) return i;
      }
      return free();
    };

    const writeInto = (i: number, item: PageElement): boolean => {
      const c = cells[i];
      const state = states[i];
      if (def.sit === "line" && c.rule) {
        // A small ruled card: write on its lines.
        const leftover = writeFlow(st, z, i, item);
        if (leftover) {
          // Cards are small; keep the rest in the same card rather than splitting the idea.
          const h = heightOf(leftover);
          put(st, { ...leftover, x: c.x + c.inset, y: state.cursor, w: c.w - c.inset, h });
          state.cursor = snapUp(state.cursor + h, c.y, c.rule);
        }
        return true;
      }
      const width = c.w - c.inset * 2;
      let t: PageElement = item;
      if (item.type === "text") {
        t = seatText(item, item.data.text, width, def, def.placeholder ? { fill: `${def.id}:${c.key}` } : {});
      } else {
        t = { ...item, w: Math.min(Math.abs(item.w), width) } as PageElement;
      }
      const h = input.estimate(t, Math.abs(t.w));
      const y = def.sit === "middle" ? c.y + Math.max(0, (c.h - h) / 2) : state.cursor;
      put(st, { ...t, x: c.x + c.inset - (item.type === "text" ? 4 : 0), y, h } as PageElement);
      state.used = true;
      state.cursor = y + h + 4;
      return true;
    };

    // One element for a named cell: it all goes there.
    if (slot) {
      const i = cellFor(slot);
      if (i < 0) return el;
      writeInto(i, el);
      return null;
    }
    // A plain text or list: each line or item is its own entry.
    const entries = el.type === "text" || el.type === "list" ? entriesOf(z, el) : null;
    if (!entries || (def.sit === "line" && el.type === "text" && !el.data.text.includes("\n") && !entries[0]?.key)) {
      const i = cellFor(undefined);
      if (i < 0) return el;
      writeInto(i, el);
      return null;
    }
    const left: Entry[] = [];
    for (const e of entries) {
      const i = cellFor(e.key);
      if (i < 0) {
        left.push(e);
        continue;
      }
      const size = el.type === "text" ? el.data.size : "md";
      writeInto(i, textEl(st.pageId, e.text, clampSize(size, def.maxSize)));
    }
    if (!left.length) return null;
    return { ...el, id: newId(), type: "list", data: { style: "bullet", items: left.map((e) => ({ id: newId(), text: e.key ? `${e.key}: ${e.text}` : e.text })) } } as PageElement;
  };

  /* ---- box: one printed placeholder ---- */

  const writeBox = (st: PageState, z: MeasuredZone, el: PageElement): PageElement | null => {
    const s = z.slots[0];
    const state = st.slots.get(z.def.id)![0];
    if (state.used || !(z.def.accepts ?? []).includes(el.type as "code" | "text")) return el;
    if (el.type === "code") {
      const h = input.estimate({ ...el, w: s.w }, s.w);
      if (h > s.h + 48) return el;
      put(st, { ...el, x: s.x, y: s.y, w: s.w, h, data: { ...el.data, fill: z.def.id } });
    } else if (el.type === "text") {
      const width = s.w - s.inset * 2;
      const t = seatText(el, el.data.text.replace(/\s+/g, " ").trim(), width, z.def, { fill: z.def.id });
      const h = input.estimate(t, width);
      put(st, { ...t, x: s.x + s.inset, y: s.y + Math.max(0, (s.h - h) / 2), h });
    } else return el;
    state.used = true;
    return null;
  };

  const write = (st: PageState, z: MeasuredZone, el: PageElement, slot?: string): PageElement | null => {
    switch (z.def.kind) {
      case "flow":
        return writeFlow(st, z, 0, el);
      case "field":
        return writeField(st, z, el);
      case "rows":
        return writeRows(st, z, el, slot);
      case "cells":
        return writeCells(st, z, el, slot);
      case "box":
        return writeBox(st, z, el);
    }
  };

  /** The zones to try for an element, best first. */
  const candidates = (d: ZoneDraft): MeasuredZone[] => {
    const explicit = d.zone ? byId.get(d.zone) : undefined;
    if (explicit) return [explicit];
    const el = d.el;
    const pick = (f: (z: MeasuredZone) => boolean) => zones.filter(f);
    const preferred =
      el.type === "list" && el.data.style === "check"
        ? pick((z) => z.def.marker === "check")
        : el.type === "code"
          ? pick((z) => z.def.kind === "box" && !!z.def.accepts?.includes("code"))
          : el.type === "table"
            ? pick((z) => z.cols.length > 0)
            : [];
    const defaults = guide.defaults.map((id) => byId.get(id)).filter((z): z is MeasuredZone => !!z);
    return [...new Set([...preferred, ...defaults])];
  };

  for (const d of input.drafts) {
    if (!WRITTEN.has(d.el.type) && !d.zone) {
      rest.push(d);
      continue;
    }
    const options = candidates(d);
    if (!options.length) {
      rest.push(d);
      continue;
    }
    let el: PageElement | null = d.el;
    let pageId = input.pageId;
    // Fill the candidates on this page, then carry on onto following pages.
    for (let guard = 0; el && guard < 20; guard++) {
      const st = stateOf(pageId);
      for (const z of options) {
        if (!el) break;
        el = write(st, z, el, d.slot);
      }
      if (el) pageId = input.nextPage(pageId);
    }
    if (el) rest.push({ el });
  }

  return { placed, rest };
}

/** Bounds of placed elements, for callers that track occupied space. */
export const placedRects = (els: PageElement[]) => els.map((el) => bounds(el));

export { WEEKDAYS };
