"use client";

import { useLayoutEffect, useRef } from "react";

import { newId } from "@/components/workspace/element-factory";
import { patchData } from "@/components/workspace/use-notebook-doc";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { FONT_META, INK_CLASS, fontOf, listFontSize, seatMetrics, type ElementOf, type ListItem } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

/**
 * Bulleted, numbered or checklist items. Checkboxes work without entering edit
 * mode; while editing, Enter adds an item and Backspace on an empty one removes it.
 *
 * A list seated on a template's guides (`rule`) spaces its items to the
 * guide pitch so every item lands on a printed line or row.
 */
export function ListBody({ el, editing }: { el: ElementOf<"list">; editing: boolean }) {
  const ws = useWorkspace();
  const { style, items } = el.data;
  const fontSize = listFontSize(el.data);
  const meta = FONT_META[fontOf(el.data)];
  const seat = seatMetrics(el.data, fontSize);
  const line = seat ? seat.pitch : Math.round(Math.max(24, fontSize * meta.leading));
  const focusId = useRef<string | null>(editing ? (items.at(-1)?.id ?? null) : null);
  const listRef = useRef<HTMLOListElement>(null);

  useLayoutEffect(() => {
    if (!editing) return;
    const id = focusId.current ?? items.at(-1)?.id;
    focusId.current = null;
    const input = listRef.current?.querySelector<HTMLInputElement>(`[data-item="${id}"]`);
    if (input && document.activeElement !== input) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }, [editing, items]);

  const setItems = (next: ListItem[], record = false) => ws.update((d) => patchData<ElementOf<"list">>(d, el.id, { items: next }), { record });

  const marker = (i: number, item: ListItem) => {
    if (style === "check") {
      return (
        <button
          type="button"
          data-interactive
          role="checkbox"
          aria-checked={!!item.checked}
          aria-label={item.checked ? "Mark as not done" : "Mark as done"}
          onClick={() => setItems(items.map((it) => (it.id === item.id ? { ...it, checked: !it.checked } : it)), !editing)}
          className={cn(
            "flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors",
            // Opaque, so a seated checklist covers the template's printed boxes.
            item.checked ? "border-brand bg-brand text-brand-foreground" : "border-zinc-400 bg-white hover:border-brand dark:border-zinc-500 dark:bg-zinc-900",
          )}
          style={{ marginTop: (line - 18) / 2 }}
        >
          {item.checked && (
            <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
              <path d="M2.5 6.2 5 8.5 9.5 3.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
      );
    }
    if (style === "number") return <span className="w-6 shrink-0 text-right font-medium text-zinc-500 tabular-nums dark:text-zinc-400">{i + 1}.</span>;
    return (
      <span
        className="ml-1.5 size-1.5 shrink-0 rounded-full bg-zinc-700 dark:bg-zinc-300"
        style={{ marginTop: (line - 6) / 2 }}
      />
    );
  };

  return (
    <ol
      ref={listRef}
      className={cn("px-1", meta.className, el.data.color ? INK_CLASS[el.data.color] : "text-zinc-900 dark:text-zinc-100", seat ? "" : "space-y-1.5 py-1")}
      // The shift seats baselines on the rules; the negative margin keeps the box a whole number of lines tall.
      style={
        seat
          ? { fontSize, lineHeight: `${seat.pitch}px`, paddingTop: seat.shift, marginBottom: -seat.shift }
          : { fontSize, lineHeight: `${line}px` }
      }
    >
      {items.map((item, i) => (
        <li key={item.id} className="flex items-start gap-2.5">
          {marker(i, item)}
          {editing ? (
            <input
              data-item={item.id}
              style={{ height: line }}
              value={item.text}
              placeholder="List item"
              aria-label={`Item ${i + 1}`}
              onChange={(e) => setItems(items.map((it) => (it.id === item.id ? { ...it, text: e.target.value } : it)))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  const next = { id: newId(), text: "" };
                  focusId.current = next.id;
                  setItems([...items.slice(0, i + 1), next, ...items.slice(i + 1)]);
                } else if (e.key === "Backspace" && item.text === "" && items.length > 1) {
                  e.preventDefault();
                  focusId.current = items[Math.max(0, i - 1)].id;
                  setItems(items.filter((it) => it.id !== item.id));
                } else if (e.key === "ArrowUp" && i > 0) {
                  e.preventDefault();
                  listRef.current?.querySelector<HTMLInputElement>(`[data-item="${items[i - 1].id}"]`)?.focus();
                } else if (e.key === "ArrowDown" && i < items.length - 1) {
                  e.preventDefault();
                  listRef.current?.querySelector<HTMLInputElement>(`[data-item="${items[i + 1].id}"]`)?.focus();
                }
              }}
              className={cn(
                "min-w-0 flex-1 bg-transparent outline-none",
                " placeholder:text-zinc-400 dark:placeholder:text-zinc-500",
                item.checked && "text-zinc-400 line-through dark:text-zinc-500",
              )}
            />
          ) : (
            <span className={cn("min-w-0 flex-1 break-words", item.checked && "text-zinc-400 line-through dark:text-zinc-500", !item.text && "text-zinc-400")}>
              {item.text || "List item"}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
