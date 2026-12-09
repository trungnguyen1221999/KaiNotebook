"use client";

import { useCallback, useMemo, useState } from "react";

import type { NotebookDoc, PageElement } from "@/lib/notebooks/elements";

/**
 * The open notebook's pages and elements, with undo/redo.
 *
 * Every change goes through `update`. By default it records an undo step.
 * Continuous gestures (dragging, resizing, typing) call `checkpoint()` once at
 * the start and then `update(fn, { record: false })` on every frame, so the
 * whole gesture undoes in one step.
 */

const LIMIT = 200;

/** `tag` names the latest undo step while nothing has been recorded on top of it (e.g. an agent run). */
type History = { past: NotebookDoc[]; present: NotebookDoc; future: NotebookDoc[]; tag?: string | null };

export type DocUpdate = (doc: NotebookDoc) => NotebookDoc;
export type UpdateOptions = { record?: boolean; tag?: string };

export function useNotebookDoc(initial: NotebookDoc) {
  const [history, setHistory] = useState<History>({ past: [], present: initial, future: [] });

  const update = useCallback((fn: DocUpdate, opts?: UpdateOptions) => {
    setHistory((h) => {
      const next = fn(h.present);
      // Unrecorded changes may still name the latest step (a streamed agent run finishing).
      if (opts?.record === false) return next === h.present && !opts.tag ? h : { ...h, present: next, ...(opts.tag ? { tag: opts.tag } : {}) };
      if (next === h.present) return h;
      return { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [], tag: opts?.tag ?? null };
    });
  }, []);

  /**
   * Throws away a tagged step. If it is still the latest step it is popped
   * exactly (restoring edits and deletions too); otherwise `fallback` runs as
   * a new step so later work is kept.
   */
  const discardTagged = useCallback((tag: string, fallback: DocUpdate) => {
    setHistory((h) => {
      if (h.tag === tag && h.past.length) return { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: h.future, tag: null };
      const next = fallback(h.present);
      return next === h.present ? h : { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [], tag: null };
    });
  }, []);

  /** Saves the current state as an undo step without changing it. */
  const checkpoint = useCallback(() => {
    setHistory((h) => ({ past: [...h.past, h.present].slice(-LIMIT), present: h.present, future: [], tag: null }));
  }, []);

  /** Drops the last checkpoint if nothing changed since it, so empty gestures leave no undo step. */
  const settle = useCallback(() => {
    setHistory((h) => (h.past.at(-1) === h.present ? { ...h, past: h.past.slice(0, -1) } : h));
  }, []);

  /** Throws away everything since the last undo step (e.g. a new text box left empty). */
  const revert = useCallback(() => {
    setHistory((h) => (h.past.length ? { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: h.future, tag: null } : h));
  }, []);

  /**
   * Removes an element that was just created and left empty. If its creation
   * was the last undo step, that step is dropped too, so undo doesn't stall on it.
   */
  const discardNew = useCallback((id: string) => {
    setHistory((h) => {
      const top = h.past.at(-1);
      if (top && !top.elements.some((el) => el.id === id)) return { past: h.past.slice(0, -1), present: top, future: h.future, tag: null };
      return { ...h, present: removeElements(h.present, [id]) };
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((h) =>
      h.past.length ? { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future], tag: null } : h,
    );
  }, []);

  const redo = useCallback(() => {
    setHistory((h) =>
      h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), tag: null } : h,
    );
  }, []);

  /**
   * Applies a change to every snapshot, including undo history. Used when an
   * upload or link preview finishes, so undoing never brings back a spinner.
   */
  const patchEverywhere = useCallback((fn: DocUpdate) => {
    setHistory((h) => ({ past: h.past.map(fn), present: fn(h.present), future: h.future.map(fn) }));
  }, []);

  const actions = useMemo(
    () => ({ update, checkpoint, settle, revert, discardNew, undo, redo, patchEverywhere, discardTagged }),
    [update, checkpoint, settle, revert, discardNew, undo, redo, patchEverywhere, discardTagged],
  );

  return {
    doc: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    ...actions,
  };
}

/* ----------------------------- Pure helpers ------------------------------ */

export function mapElements(doc: NotebookDoc, ids: Iterable<string>, fn: (el: PageElement) => PageElement): NotebookDoc {
  const set = new Set(ids);
  let changed = false;
  const elements = doc.elements.map((el) => {
    if (!set.has(el.id)) return el;
    const next = fn(el);
    if (next !== el) changed = true;
    return next;
  });
  return changed ? { ...doc, elements } : doc;
}

export function patchElement<T extends PageElement>(doc: NotebookDoc, id: string, patch: (el: T) => Partial<T>): NotebookDoc {
  return mapElements(doc, [id], (el) => ({ ...el, ...patch(el as T) }) as PageElement);
}

export function patchData<T extends PageElement>(doc: NotebookDoc, id: string, data: Partial<T["data"]>): NotebookDoc {
  return mapElements(doc, [id], (el) => ({ ...el, data: { ...el.data, ...data } }) as PageElement);
}

export function addElements(doc: NotebookDoc, els: PageElement[]): NotebookDoc {
  return els.length ? { ...doc, elements: [...doc.elements, ...els] } : doc;
}

export function removeElements(doc: NotebookDoc, ids: Iterable<string>): NotebookDoc {
  const set = new Set(ids);
  const elements = doc.elements.filter((el) => !set.has(el.id));
  return elements.length === doc.elements.length ? doc : { ...doc, elements };
}

/** The next z above everything on a page. */
export function topZ(doc: NotebookDoc, pageId: string) {
  let z = 0;
  for (const el of doc.elements) if (el.pageId === pageId && el.z >= z) z = el.z + 1;
  return z;
}

export function bottomZ(doc: NotebookDoc, pageId: string) {
  let z = 0;
  for (const el of doc.elements) if (el.pageId === pageId && el.z <= z) z = el.z - 1;
  return z;
}
