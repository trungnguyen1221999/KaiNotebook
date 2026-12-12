"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { saveNotebookContent } from "@/lib/notebooks/content-actions";
import { isTransient, type NotebookDoc, type PageElement, type SaveInput } from "@/lib/notebooks/elements";

/**
 * Saves the notebook a moment after edits stop (or every few seconds during
 * long edits), sending only what changed since the last successful save.
 */

const DEBOUNCE = 700;
/** Continuous editing still saves at least this often. */
const MAX_WAIT = 4000;
const RETRY = 5000;

export type SaveStatus = "saved" | "unsaved" | "saving" | "error";

type Snapshot = { pages: string; pageIds: Set<string>; elements: Map<string, string> };

const serialize = (el: PageElement) => JSON.stringify([el.pageId, el.type, el.x, el.y, el.w, el.h, el.z, el.data]);

function snapshot(doc: NotebookDoc): Snapshot {
  return {
    // Template edits are saved on their own through the backend, so they don't count as a page change.
    pages: JSON.stringify(doc.pages.map((p) => [p.id, p.template])),
    pageIds: new Set(doc.pages.map((p) => p.id)),
    elements: new Map(doc.elements.filter((el) => !isTransient(el)).map((el) => [el.id, serialize(el)])),
  };
}

function diff(saved: Snapshot, doc: NotebookDoc, notebookId: string) {
  const current = snapshot(doc);
  const liveIds = new Set(doc.elements.map((el) => el.id));

  const upserts = doc.elements.filter((el) => current.elements.has(el.id) && current.elements.get(el.id) !== saved.elements.get(el.id));
  // An element that is transient again (e.g. re-fetching a preview) is not deleted.
  const deletedElementIds = [...saved.elements.keys()].filter((id) => !liveIds.has(id));
  const pagesChanged = current.pages !== saved.pages;
  const deletedPageIds = [...saved.pageIds].filter((id) => !current.pageIds.has(id));

  if (!upserts.length && !deletedElementIds.length && !pagesChanged) return { input: null, next: current };

  const input: SaveInput = {
    notebookId,
    pages: pagesChanged ? doc.pages : undefined,
    deletedPageIds,
    upserts,
    deletedElementIds,
  };
  // Elements that were transient keep their last saved form in the snapshot.
  for (const [id, value] of saved.elements) if (liveIds.has(id) && !current.elements.has(id)) current.elements.set(id, value);
  return { input, next: current };
}

export function useAutosave(notebookId: string, doc: NotebookDoc, initial: NotebookDoc) {
  const [savedDoc, setSavedDoc] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const saved = useRef<Snapshot | null>(null);
  const latest = useRef(doc);
  const inflight = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstDirtyAt = useRef<number | null>(null);
  /** Lets a finished save start the next one without `flush` referencing itself. */
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (inflight.current) {
      again.current = true;
      return;
    }
    saved.current ??= snapshot(initial);
    const doc = latest.current;
    const { input, next } = diff(saved.current, doc, notebookId);
    firstDirtyAt.current = null;
    if (!input) {
      saved.current = next;
      setSavedDoc(doc);
      return;
    }

    inflight.current = true;
    setSaving(true);
    const result = await saveNotebookContent(input).catch(() => ({ ok: false as const, error: "offline" }));
    inflight.current = false;
    setSaving(false);

    if (result.ok) {
      saved.current = next;
      setSavedDoc(doc);
      setFailed(false);
      if (again.current || latest.current !== doc) {
        again.current = false;
        void flushRef.current();
      }
    } else {
      setFailed(true);
      again.current = false;
      timer.current = setTimeout(() => void flushRef.current(), RETRY);
    }
  }, [initial, notebookId]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    latest.current = doc;
    if (doc === savedDoc) return;
    const now = Date.now();
    firstDirtyAt.current ??= now;
    const wait = Math.max(0, Math.min(DEBOUNCE, firstDirtyAt.current + MAX_WAIT - now));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), wait);
  }, [doc, savedDoc, flush]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const status: SaveStatus = saving ? "saving" : failed ? "error" : doc !== savedDoc ? "unsaved" : "saved";

  // Warn before leaving with changes that haven't reached the server.
  useEffect(() => {
    if (status === "saved") return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      void flush();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [status, flush]);

  return { status, saveNow: flush };
}
