"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Toaster, toast } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AgentPanel } from "@/components/workspace/agent/agent-panel";
import { applyAgentOps, authoredToOps, type PendingRun } from "@/components/workspace/agent/apply-ops";
import { AiPopover } from "@/components/workspace/ai-cursor/ai-popover";
import { withAttachedNotes, type PendingNote } from "@/components/workspace/ai-cursor/notes";
import { useAiCursor } from "@/components/workspace/ai-cursor/use-ai-cursor";
import { queueReveal } from "@/components/workspace/agent/reveal";
import { useAgentChat } from "@/components/workspace/agent/use-agent-chat";
// Registers the DOM measurer for template zones (writing on a template's printed lines).
import "@/components/workspace/template-zones-dom";
import {
  DEFAULT_DATA,
  DEFAULT_SIZE,
  EDITABLE,
  centredAt,
  cloneElements,
  freeSpot,
  makeElement,
  markdownToPieces,
  newId,
  settleOverlaps,
  type Rect,
} from "@/components/workspace/element-factory";
import { InkDefs } from "@/components/workspace/elements/ink-body";
import { localPreviews } from "@/components/workspace/elements/local-previews";
import type { InsertKind } from "@/components/workspace/insert-menu";
import { PageCanvas } from "@/components/workspace/page-canvas";
import { PAGE_HEIGHT, PAGE_WIDTH } from "@/components/workspace/page-surface";
import { PageSidebar } from "@/components/workspace/page-sidebar";
import { SelectionToolbar } from "@/components/workspace/selection-toolbar";
import { ToolTray } from "@/components/workspace/tool-tray";
import { TrayDock } from "@/components/workspace/tray-dock";
import { DRAWING_TOOLS, ZOOM_STEPS, type WorkspaceTool } from "@/components/workspace/types";
import { useAutosave } from "@/components/workspace/use-autosave";
import {
  addElements,
  bottomZ,
  mapElements,
  patchData,
  removeElements,
  topZ,
  useNotebookDoc,
} from "@/components/workspace/use-notebook-doc";
import { WorkspaceContext, type Point, type WorkspaceApi, type WorkspaceSnapshot } from "@/components/workspace/workspace-context";
import { WorkspaceHeader } from "@/components/workspace/workspace-header";
import { useVoiceNotes, type VoiceTextOptions } from "@/components/workspace/voice/use-voice-notes";
import { VoiceRecorder } from "@/components/workspace/voice/voice-recorder";
import { writeVoiceText } from "@/components/workspace/voice/voice-writer";
import { useBilling } from "@/components/billing/billing-provider";
import { UserRealtime } from "@/components/realtime/user-realtime";
import { requestAssetUpload, updateTemplateSlot } from "@/lib/notebooks/content-actions";
import {
  IMAGE_TYPES,
  SHAPE_KINDS,
  STROKE_WIDTHS,
  UPLOAD_LIMITS,
  elementSchema,
  type InkColor,
  type NotebookDoc,
  type PageElement,
  type PageSlot,
  type ShapeKind,
  type StickyColor,
  type TextSize,
} from "@/lib/notebooks/elements";
import { DEFAULT_TOOL_SETTINGS, parseToolSettings, type ToolSettings } from "@/lib/notebooks/ink";
import { fetchLinkPreview } from "@/lib/notebooks/link-preview";
import { useCustomTemplates } from "@/components/templates/custom-templates-context";
import { baseTemplate, templateInfo, type TemplateKey } from "@/lib/notebooks/templates";
import { useIsMobile } from "@/hooks/use-mobile";
import type { AgentOp } from "@/lib/agent/protocol";
import { bounds } from "@/lib/notebooks/elements";
import type { NotebookRole } from "@/lib/notebooks/sharing";
import { cn } from "@/lib/utils";
import { ExportDialog } from "@/components/workspace/export/export-dialog";
import { ShareDialog } from "@/components/workspace/share/share-dialog";

type WorkspaceNotebook = {
  id: string;
  title: string;
  emoji: string;
  template: TemplateKey;
  /** The viewer's access: "view" opens the notebook read-only. */
  role: NotebookRole;
};

const MOBILE = "(max-width: 767px)";
/** Horizontal breathing room around pages when fitting to width. */
const FIT_GUTTER = 48;
const MIN_ZOOM = ZOOM_STEPS[0];
const MAX_ZOOM = ZOOM_STEPS[ZOOM_STEPS.length - 1];
const CLIP_TYPE = "application/x-agentic-notebook";
/** Per-browser drawing preferences (each tool's colour, size and mode). */
const TOOL_SETTINGS_KEY = "notebook:tool-settings:v1";

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && !!target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])");
const URL_RE = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i;

/** What was last copied, for browsers that drop custom clipboard types. */
let internalClipboard: { text: string; json: string } | null = null;

/** Readable text for pasting elements into other apps. */
function plainText(els: PageElement[]) {
  return els
    .map((el) => {
      switch (el.type) {
        case "text":
        case "sticky":
          return el.data.text;
        case "code":
          return el.data.code;
        case "equation":
          return el.data.latex;
        case "link":
          return el.data.url;
        case "list":
          return el.data.items.map((it, i) => `${el.data.style === "number" ? `${i + 1}.` : el.data.style === "check" ? (it.checked ? "[x]" : "[ ]") : "•"} ${it.text}`).join("\n");
        case "table":
          return el.data.rows.map((r) => r.join("\t")).join("\n");
        case "file":
        case "image":
          return el.data.name;
        default:
          return "";
      }
    })
    .filter(Boolean)
    .join("\n\n");
}

function imageSize(url: string) {
  return new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 360, h: img.naturalHeight || 240 });
    img.onerror = reject;
    img.src = url;
  });
}

export function NotebookWorkspace({
  notebook,
  initialDoc,
  initialPageId,
  canInvite,
}: {
  notebook: WorkspaceNotebook;
  initialDoc: NotebookDoc;
  /** Open at this page (e.g. the page a scheduled run wrote). */
  initialPageId?: string;
  /** False for guests: they have no email, so sharing needs a Google sign-in. */
  canInvite: boolean;
}) {
  const readOnly = notebook.role === "view";
  const { byId: customTemplates } = useCustomTemplates();
  const history = useNotebookDoc(initialDoc);
  const { doc, update, checkpoint, settle, discardNew, undo, redo, patchEverywhere, discardTagged } = history;
  const pages = doc.pages;
  const save = useAutosave(notebook.id, doc, initialDoc);
  // Template edits go to the backend right away, and a page added a moment ago must have been saved first.
  const saveNowRef = useRef(save.saveNow);
  const slotChain = useRef<Promise<boolean>>(Promise.resolve(true));
  useLayoutEffect(() => {
    saveNowRef.current = save.saveNow;
  });

  const startPage = initialPageId && pages.some((p) => p.id === initialPageId) ? initialPageId : null;
  const [activeId, setActiveId] = useState(startPage ?? pages[0].id);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<WorkspaceTool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  const [ink, setInk] = useState<InkColor>("ink");
  const [stroke, setStroke] = useState<number>(STROKE_WIDTHS[0]);
  const [stickyColor, setStickyColor] = useState<StickyColor>("yellow");
  const [textSize] = useState<TextSize>("md");
  const [toolSettings, setToolSettings] = useState<ToolSettings>(DEFAULT_TOOL_SETTINGS);
  const [selectionRaw, setSelection] = useState<string[]>([]);
  const [editingRaw, setEditingId] = useState<string | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [dragPanning, setDragPanning] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pendingRaw, setPendingRun] = useState<PendingRun | null>(null);
  const isMobileLayout = useIsMobile();

  const scrollRef = useRef<HTMLElement>(null);
  const pageRefs = useRef(new Map<string, HTMLDivElement>());
  const nodes = useRef(new Map<string, HTMLElement>());
  const pendingScroll = useRef<string | null>(startPage);
  const createdRef = useRef<string | null>(null);
  const pasteCount = useRef(0);

  // Undo can remove the active page or selected elements; fall back gracefully.
  const elementIds = useMemo(() => new Set(doc.elements.map((el) => el.id)), [doc.elements]);
  const selection = useMemo(() => selectionRaw.filter((id) => elementIds.has(id)), [selectionRaw, elementIds]);
  const selectionSet = useMemo(() => new Set(selection), [selection]);
  const editingId = editingRaw && elementIds.has(editingRaw) ? editingRaw : null;
  const activePageId = pages.some((p) => p.id === activeId) ? activeId : pages[0].id;
  const panning = tool === "hand" || spaceHeld;

  const elementsByPage = useMemo(() => {
    const map = new Map<string, PageElement[]>();
    for (const el of doc.elements) {
      const list = map.get(el.pageId);
      if (list) list.push(el);
      else map.set(el.pageId, [el]);
    }
    return map;
  }, [doc.elements]);

  /* ------------------------ Latest state for handlers ---------------------- */

  const state = useRef<WorkspaceSnapshot>(null!);
  useLayoutEffect(() => {
    state.current = { doc, tool, zoom, selection, editingId, panning, shapeKind, ink, stroke, stickyColor, textSize, toolSettings };
  });
  const activePage = useRef(activePageId);
  useLayoutEffect(() => {
    activePage.current = activePageId;
  });

  const isMobile = () => window.matchMedia(MOBILE).matches;

  /** The middle of the visible part of a page, in page pixels. */
  const visibleCenter = useCallback((pageId: string): Point => {
    const node = document.querySelector<HTMLElement>(`[data-page="${pageId}"]`);
    const main = scrollRef.current;
    const z = state.current.zoom;
    if (!node || !main) return { x: PAGE_WIDTH / 2, y: PAGE_HEIGHT / 2 };
    const r = node.getBoundingClientRect();
    const m = main.getBoundingClientRect();
    const left = Math.max(r.left, m.left);
    const right = Math.min(r.right, m.right);
    const top = Math.max(r.top, m.top);
    const bottom = Math.min(r.bottom, m.bottom);
    if (right <= left || bottom <= top) return { x: PAGE_WIDTH / 2, y: PAGE_HEIGHT / 2 };
    return { x: ((left + right) / 2 - r.left) / z, y: ((top + bottom) / 2 - r.top) / z };
  }, []);

  /** Fetches a link's preview and stores it everywhere in history, so undo never shows a spinner. */
  const loadPreview = useCallback(
    async (id: string, url: string) => {
      const result = await fetchLinkPreview(url).catch(() => null);
      patchEverywhere((d) =>
        result?.ok ? patchData(d, id, { url: result.preview.url, preview: result.preview, status: undefined }) : patchData(d, id, { status: "error" }),
      );
    },
    [patchEverywhere],
  );

  /** An element's box as rendered: auto-height elements are often taller than their stored h. */
  const measure = useCallback((el: PageElement): Rect | null => {
    const node = nodes.current.get(el.id);
    if (!node) return null;
    const b = bounds(el);
    return { x: b.x, y: b.y, w: Math.max(node.offsetWidth, b.w), h: Math.max(node.offsetHeight, b.h, 1) };
  }, []);

  /* ------------------------------- Agent runs ------------------------------ */

  // Undoing past a run removes its elements; then there is nothing left to review.
  const pendingEls = useMemo(
    () => (pendingRaw ? doc.elements.filter((el) => pendingRaw.addedIds.has(el.id)) : []),
    [doc.elements, pendingRaw],
  );
  const pendingRun = pendingRaw && (pendingRaw.addedIds.size === 0 || pendingEls.length > 0) ? pendingRaw : null;
  const pendingByPage = useMemo(() => {
    const map = new Map<string, PageElement[]>();
    for (const el of pendingEls) map.set(el.pageId, [...(map.get(el.pageId) ?? []), el]);
    return map;
  }, [pendingEls]);
  const pendingRef = useRef(pendingRun);
  useLayoutEffect(() => {
    pendingRef.current = pendingRun;
  });
  const chatRef = useRef<ReturnType<typeof useAgentChat> | null>(null);

  const keepAgentRun = useCallback(() => {
    const run = pendingRef.current;
    if (!run) return;
    chatRef.current?.markRun(run.tag, "kept");
    setPendingRun(null);
  }, []);

  const discardAgentRun = useCallback(() => {
    const run = pendingRef.current;
    if (!run) return;
    discardTagged(run.tag, (d) => {
      const elements = d.elements.filter((el) => !run.addedIds.has(el.id));
      const emptyNewPages = new Set(run.pageIds.filter((id) => !elements.some((el) => el.pageId === id)));
      const pages = d.pages.filter((p) => !emptyNewPages.has(p.id));
      return { pages: pages.length ? pages : d.pages, elements };
    });
    chatRef.current?.markRun(run.tag, "discarded");
    setPendingRun(null);
  }, [discardTagged]);

  /* ------------------------------- Workspace API --------------------------- */

  const api = useMemo<WorkspaceApi>(() => {
    const get = () => state.current;

    const select = (ids: string[]) => {
      state.current = { ...state.current, selection: ids };
      setSelection(ids);
    };

    const endEdit = () => {
      const s = get();
      const id = s.editingId;
      if (!id) return;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      state.current = { ...s, editingId: null };
      setEditingId(null);
      const el = s.doc.elements.find((e) => e.id === id);
      const empty = el?.type === "text" && !el.data.text.trim();
      if (empty && createdRef.current === id) {
        discardNew(id);
        select([]);
      } else if (empty) {
        update((d) => removeElements(d, [id]), { record: false });
        select([]);
      } else {
        settle();
      }
      createdRef.current = null;
    };

    const beginEdit = (id: string) => {
      if (get().editingId === id) return;
      endEdit();
      checkpoint();
      createdRef.current = null;
      select([id]);
      state.current = { ...state.current, editingId: id };
      setEditingId(id);
    };

    const create = (els: PageElement[], opts?: { edit?: boolean }) => {
      if (!els.length) return;
      endEdit();
      update((d) => addElements(d, els));
      select(els.map((el) => el.id));
      if (opts?.edit) {
        createdRef.current = els[0].id;
        state.current = { ...state.current, editingId: els[0].id };
        setEditingId(els[0].id);
      }
    };

    const refreshLink = (id: string) => {
      const el = get().doc.elements.find((e) => e.id === id);
      if (el?.type !== "link") return;
      patchEverywhere((d) => patchData(d, id, { status: "loading" }));
      void loadPreview(id, el.data.url);
    };

    const upload = async (file: File, el: PageElement & { type: "image" | "file" }) => {
      const fail = (message: string) => {
        patchEverywhere((d) => removeElements(d, [el.id]));
        toast.add({ title: `Couldn't upload “${file.name}”`, description: message, type: "error" });
      };
      const res = await requestAssetUpload({
        notebookId: notebook.id,
        kind: el.type,
        name: file.name,
        contentType: file.type,
        size: file.size,
      }).catch(() => null);
      if (!res) return fail("Check your connection and try again.");
      if (!res.ok) return fail(res.error);
      const put = await fetch(res.url, { method: "PUT", headers: { "content-type": res.contentType }, body: file }).catch(() => null);
      if (!put?.ok) return fail("The upload was interrupted. Please try again.");
      patchEverywhere((d) => patchData(d, el.id, { key: res.key, uploading: undefined }));
    };

    const uploadFiles = async (files: File[], at?: { pageId: string; point: Point }) => {
      const pageId = at?.pageId ?? activePage.current;
      const origin = at?.point ?? visibleCenter(pageId);
      const created: PageElement[] = [];
      let z = topZ(get().doc, pageId);

      for (const [i, file] of files.entries()) {
        const point = { x: origin.x + i * 24, y: origin.y + i * 24 };
        const isImage = (IMAGE_TYPES as readonly string[]).includes(file.type);
        if (file.size > (isImage ? UPLOAD_LIMITS.imageBytes : UPLOAD_LIMITS.fileBytes)) {
          toast.add({ title: `“${file.name}” is too large`, description: isImage ? "Images must be 10 MB or smaller." : "Files must be 25 MB or smaller.", type: "error" });
          continue;
        }
        if (isImage) {
          const local = URL.createObjectURL(file);
          const natural = await imageSize(local).catch(() => ({ w: 360, h: 240 }));
          const scale = Math.min(1, 420 / natural.w, 480 / natural.h);
          const size = { w: Math.round(natural.w * scale), h: Math.round(natural.h * scale) };
          const el = makeElement("image", pageId, centredAt(point, size), { key: "", name: file.name, mime: file.type, uploading: true }, z++, size);
          localPreviews.set(el.id, local);
          created.push(el);
          void upload(file, el);
        } else {
          const size = DEFAULT_SIZE.file;
          const el = makeElement(
            "file",
            pageId,
            centredAt(point, size),
            { key: "", name: file.name, mime: file.type || "application/octet-stream", size: file.size, uploading: true },
            z++,
          );
          created.push(el);
          void upload(file, el);
        }
      }
      create(created);
    };

    /** Shows a page's template edits (everywhere in history, so undo never brings back an old state). */
    const setSlots = (pageId: string, change: (slots: Record<string, PageSlot>) => Record<string, PageSlot>) =>
      patchEverywhere((d) => ({
        ...d,
        pages: d.pages.map((p) => {
          if (p.id !== pageId) return p;
          const slots = change({ ...(p.slots ?? {}) });
          return { ...p, slots: Object.keys(slots).length ? slots : undefined };
        }),
      }));

    /** A slot's edit without the parts that equal the template's default; undefined when nothing is left. */
    const tidy = (slot: PageSlot | undefined): PageSlot | undefined => {
      if (!slot) return undefined;
      const edit: PageSlot = {};
      if (slot.label !== undefined) edit.label = slot.label;
      if (slot.hidden) edit.hidden = true;
      if (slot.x) edit.x = slot.x;
      if (slot.y) edit.y = slot.y;
      return Object.keys(edit).length ? edit : undefined;
    };
    const slotOf = (pageId: string, key: string) => state.current.doc.pages.find((p) => p.id === pageId)?.slots?.[key];

    /**
     * Saves one template edit in the backend, which owns it; `next` replaces the area's whole edit. It shows
     * straight away and is put back if the backend refuses. Edits go one at a time so the last answer is
     * always the latest state.
     */
    const changeSlot = (pageId: string, key: string, next: PageSlot | undefined) => {
      const before = slotOf(pageId, key);
      const edit = tidy(next);
      setSlots(pageId, (slots) => {
        if (edit) slots[key] = edit;
        else delete slots[key];
        return slots;
      });

      const run = async () => {
        const send = () =>
          updateTemplateSlot({ notebookId: notebook.id, pageId, key, label: edit?.label ?? null, hidden: edit?.hidden ?? false, x: edit?.x ?? 0, y: edit?.y ?? 0 });
        await saveNowRef.current();
        let res = await send();
        // A page added a moment ago may not have reached the backend yet.
        if (!res.ok && res.notFound) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          await saveNowRef.current();
          res = await send();
        }
        if (res.ok) {
          const saved = res.slots;
          setSlots(pageId, () => ({ ...saved }));
          return true;
        }
        setSlots(pageId, (slots) => {
          if (before) slots[key] = before;
          else delete slots[key];
          return slots;
        });
        toast.add({ title: "Couldn't save that change", description: res.error });
        return false;
      };
      const result = slotChain.current.then(run, run);
      slotChain.current = result;
      return result;
    };

    return {
      getState: get,
      update,
      checkpoint,
      settle,
      select,
      beginEdit,
      endEdit,
      create,
      setTool: (t) => {
        state.current = { ...state.current, tool: t };
        setTool(t);
      },
      setActivePage: (id) => {
        activePage.current = id;
        setActiveId(id);
      },
      registerNode: (id, node) => {
        if (node) nodes.current.set(id, node);
        else nodes.current.delete(id);
      },
      nodeOf: (id) => nodes.current.get(id),
      uploadFiles: (files, at) => void uploadFiles(files, at),
      refreshLink,
      keepAgentRun,
      discardAgentRun,
      renameSlot: (pageId, key, label) => void changeSlot(pageId, key, { ...slotOf(pageId, key), label: label ?? undefined }),
      moveSlot: (pageId, key, x, y) => void changeSlot(pageId, key, { ...slotOf(pageId, key), x, y }),
      removeSlot: (pageId, key) => {
        const before = slotOf(pageId, key);
        void changeSlot(pageId, key, { ...before, hidden: true }).then((ok) => {
          if (!ok) return;
          toast.add({
            title: "Removed from the page",
            actionProps: { children: "Undo", onClick: () => void changeSlot(pageId, key, before) },
          });
        });
      },
    };
  }, [update, checkpoint, settle, discardNew, patchEverywhere, loadPreview, notebook.id, visibleCenter, keepAgentRun, discardAgentRun]);

  /* ------------------------------- Agent runs ------------------------------ */

  /**
   * A run that is still streaming: its changes are drawn on the page live,
   * rebuilt from the doc as it was when the run began, so placement and ids
   * stay stable as more ops arrive.
   */
  const liveRun = useRef<{ messageId: string; base: NotebookDoc; pageId: string; seen: Set<string>; lastPage: string } | null>(null);

  const previewRun = useCallback(
    (ops: AgentOp[], messageId: string) => {
      let live = liveRun.current;
      if (!live || live.messageId !== messageId) {
        // A new run accepts whatever was still waiting for review.
        if (pendingRef.current) keepAgentRun();
        api.endEdit();
        api.select([]);
        checkpoint();
        live = { messageId, base: state.current.doc, pageId: activePage.current, seen: new Set(), lastPage: activePage.current };
        liveRun.current = live;
      }
      const result = applyAgentOps(live.base, ops, { currentPageId: live.pageId, template: baseTemplate(notebook.template), measure });
      update(() => result.doc, { record: false });
      const byId = new Map(result.doc.elements.map((el) => [el.id, el]));
      const fresh = result.addedIds.filter((id) => !live.seen.has(id)).map((id) => byId.get(id)!);
      for (const el of fresh) live.seen.add(el.id);
      queueReveal(fresh);
      // Follow the drawing when it moves to another page.
      const target = fresh.at(-1)?.pageId;
      if (target && target !== live.lastPage) {
        live.lastPage = target;
        requestAnimationFrame(() => scrollToPageRef.current(target));
      }
    },
    [api, checkpoint, keepAgentRun, measure, notebook.template, update],
  );

  /** Fetches the previews of link cards a run just added, which are placed without one. */
  const loadNewLinks = useCallback(
    (doc: NotebookDoc, addedIds: string[]) => {
      const added = new Set(addedIds);
      for (const el of doc.elements) if (added.has(el.id) && el.type === "link" && !el.data.preview) void loadPreview(el.id, el.data.url);
    },
    [loadPreview],
  );

  // Link cards the backend wrote (a scheduled task) come without a preview: fetch them once, when the notebook opens.
  useEffect(() => {
    if (readOnly) return;
    for (const el of state.current.doc.elements) {
      if (el.type === "link" && !el.data.preview && !el.data.status) void loadPreview(el.id, el.data.url);
    }
    // Only on open: a link whose preview failed shows its retry button instead of being fetched again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Applies agent changes as one undo step and previews them for Keep/Discard. */
  const applyRun = useCallback(
    (ops: AgentOp[], messageId: string | null) => {
      const live = liveRun.current && liveRun.current.messageId === messageId ? liveRun.current : null;
      liveRun.current = null;
      if (live) {
        // The run is already on the page; commit it as the step the preview's checkpoint opened.
        const opts = { currentPageId: live.pageId, template: baseTemplate(notebook.template), measure };
        const result = applyAgentOps(live.base, ops, opts);
        if (!result.changed) {
          update(() => live.base, { record: false });
          settle();
          return null;
        }
        const tag = newId();
        update(() => result.doc, { record: false, tag });
        const run: PendingRun = {
          tag,
          addedIds: new Set(result.addedIds),
          settleIds: new Set(result.settleIds),
          pageIds: result.pageIds,
          count: result.changed,
          messageId,
        };
        pendingRef.current = run;
        setPendingRun(run);
        loadNewLinks(result.doc, result.addedIds);
        return { tag, count: result.changed };
      }

      // A new run accepts whatever was still waiting for review.
      if (pendingRef.current) keepAgentRun();
      const base = state.current.doc;
      const opts = { currentPageId: activePage.current, template: baseTemplate(notebook.template), measure };
      const result = applyAgentOps(base, ops, opts);
      if (!result.changed) return null;
      const tag = newId();
      api.endEdit();
      api.select([]);
      update((d) => (d === base ? result.doc : applyAgentOps(d, ops, opts).doc), { tag });
      const byId = new Map(result.doc.elements.map((el) => [el.id, el]));
      queueReveal(result.addedIds.map((id) => byId.get(id)!).filter(Boolean));
      const run: PendingRun = {
        tag,
        addedIds: new Set(result.addedIds),
        settleIds: new Set(result.settleIds),
        pageIds: result.pageIds,
        count: result.changed,
        messageId,
      };
      pendingRef.current = run;
      setPendingRun(run);
      loadNewLinks(result.doc, result.addedIds);
      // Bring the new content into view when it landed on another page.
      const first = result.doc.elements.find((el) => el.id === result.addedIds[0]);
      if (first && first.pageId !== activePage.current) requestAnimationFrame(() => scrollToPageRef.current(first.pageId));
      return { tag, count: result.changed };
    },
    [api, keepAgentRun, loadNewLinks, measure, notebook.template, settle, update],
  );

  // Once new content has rendered at its real size, nudge anything that grew into a neighbour.
  useEffect(() => {
    if (!pendingRaw?.settleIds.size) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const moves = settleOverlaps(state.current.doc, pendingRaw.settleIds, measure);
        if (moves.size) update((d) => mapElements(d, moves.keys(), (el) => ({ ...el, y: moves.get(el.id)! })), { record: false });
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [pendingRaw, measure, update]);

  const chat = useAgentChat({
    getTarget: useCallback(() => ({ notebookId: notebook.id, pageId: activePage.current }), [notebook.id]),
    applyOps: applyRun,
    previewOps: previewRun,
  });
  useLayoutEffect(() => {
    chatRef.current = chat;
  });

  const aiCursor = useAiCursor({
    api,
    measure,
    attachSelection: chat.attachSelection,
    openAgent: useCallback(() => setAgentOpen(true), []),
    pageBusy: useCallback(() => liveRun.current !== null, []),
  });
  const pendingNotesByPage = useMemo(() => {
    const map = new Map<string, PendingNote[]>();
    for (const n of aiCursor.pendingNotes) map.set(n.pageId, [...(map.get(n.pageId) ?? []), n]);
    return map;
  }, [aiCursor.pendingNotes]);

  const insertFromChat = useCallback(
    (text: string, kind: "markdown" | "sticky") => {
      const pageId = activePage.current;
      const authored =
        kind === "sticky"
          ? [{ type: "sticky" as const, data: { text: text.trim().slice(0, 2_000), color: state.current.stickyColor } }]
          : markdownToPieces(text, baseTemplate(state.current.doc.pages.find((p) => p.id === pageId)?.template ?? notebook.template));
      if (!authored.length) return 0;
      return applyRun(authoredToOps(authored, pageId), null)?.count ?? 0;
    },
    [applyRun, notebook.template],
  );

  /* ------------------------------ Voice notes ----------------------------- */

  const billing = useBilling();
  // Only shown while recording, so reading storage during the first render can't cause a hydration mismatch.
  const [voiceLanguage, setVoiceLanguage] = useState(() => {
    try {
      return localStorage.getItem("voice-notes-language") || "auto";
    } catch {
      return "auto";
    }
  });
  const changeVoiceLanguage = useCallback((code: string) => {
    setVoiceLanguage(code);
    try {
      localStorage.setItem("voice-notes-language", code);
    } catch {}
  }, []);

  /** The paragraph dictation is currently writing into. */
  const voiceCursor = useRef<string | null>(null);

  /**
   * Writes a transcribed phrase onto the page: appended to the current
   * paragraph, or as a new paragraph (its own undo step) after a pause.
   */
  const writeVoice = useCallback(
    (text: string, { newParagraph }: VoiceTextOptions) => {
      const s = state.current;
      const input = {
        text,
        newParagraph,
        cursorId: voiceCursor.current,
        pageId: activePage.current,
        newId: newId(),
        template: baseTemplate(notebook.template),
        measure,
        editingId: s.editingId,
      };
      const base = s.doc;
      const result = writeVoiceText(base, input);
      if (result.doc === base) return;
      voiceCursor.current = result.cursorId;
      // Phrases can land in the same tick; the next one must build on this one.
      state.current = { ...s, doc: result.doc };
      update((d) => (d === base ? result.doc : writeVoiceText(d, input).doc), result.created ? undefined : { record: false });
      if (result.added.length) queueReveal(result.added);

      // Keep the words being written in view, following them onto a new page.
      const targetId = result.cursorId;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!targetId) return;
          const target = state.current.doc.elements.find((el) => el.id === targetId);
          if (target && target.pageId !== activePage.current) {
            activePage.current = target.pageId;
            setActiveId(target.pageId);
          }
          nodes.current.get(targetId)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }),
      );
    },
    [measure, notebook.template, update],
  );

  const voice = useVoiceNotes({
    notebookId: notebook.id,
    language: voiceLanguage === "auto" ? null : voiceLanguage,
    onText: writeVoice,
    onError: (title, description) => toast.add({ title, description, type: "error" }),
    onLimit: () => {
      billing.markAiExhausted();
      billing.openUpgrade("ai");
    },
    onSessionStart: () => {
      voiceCursor.current = null;
      billing.noteAiUse();
    },
  });
  const toggleVoice = useCallback(() => {
    if (voice.status === "idle") void voice.start();
    else voice.stop();
  }, [voice]);
  const toggleVoiceRef = useRef(toggleVoice);
  useLayoutEffect(() => {
    toggleVoiceRef.current = toggleVoice;
  });

  /* ------------------------------ Insert & edit ---------------------------- */

  const insertLink = useCallback(
    (url: string, at?: { pageId: string; point: Point }) => {
      const pageId = at?.pageId ?? activePage.current;
      const size = DEFAULT_SIZE.link;
      const spot = centredAt(at?.point ?? visibleCenter(pageId), { w: size.w, h: 220 });
      const el = makeElement("link", pageId, at ? spot : freeSpot(state.current.doc, pageId, spot), { url, status: "loading" }, topZ(state.current.doc, pageId));
      api.create([el]);
      void loadPreview(el.id, url);
    },
    [api, loadPreview, visibleCenter],
  );

  const insert = useCallback(
    (kind: InsertKind) => {
      const pageId = activePage.current;
      const c = visibleCenter(pageId);
      const z = topZ(state.current.doc, pageId);
      const type = kind === "bullet" || kind === "number" || kind === "check" ? "list" : kind;
      const size = DEFAULT_SIZE[type];
      const at = freeSpot(state.current.doc, pageId, centredAt(c, size));
      const el =
        type === "list"
          ? makeElement("list", pageId, at, DEFAULT_DATA.list(kind as "bullet" | "number" | "check"), z)
          : type === "table"
            ? makeElement("table", pageId, at, DEFAULT_DATA.table(), z)
            : type === "code"
              ? makeElement("code", pageId, at, DEFAULT_DATA.code(), z)
              : makeElement("equation", pageId, at, DEFAULT_DATA.equation(), z);
      api.create([el], { edit: true });
      setTool("select");
    },
    [api, visibleCenter],
  );

  const deleteSelection = useCallback(() => {
    const ids = state.current.selection;
    if (!ids.length) return;
    api.endEdit();
    update((d) => removeElements(d, ids));
    api.select([]);
  }, [api, update]);

  const duplicateSelection = useCallback(() => {
    const s = state.current;
    const els = s.doc.elements.filter((el) => s.selection.includes(el.id));
    if (!els.length) return;
    const z = Math.max(...els.map((el) => topZ(s.doc, el.pageId)));
    api.create(cloneElements(els, null, 24, z));
  }, [api]);

  const restack = useCallback(
    (dir: "front" | "back") => {
      const s = state.current;
      const els = s.doc.elements.filter((el) => s.selection.includes(el.id)).sort((a, b) => a.z - b.z);
      if (!els.length) return;
      update((d) => {
        const base = dir === "front" ? topZ(d, els[0].pageId) : bottomZ(d, els[0].pageId) - els.length;
        const order = new Map(els.map((el, i) => [el.id, base + i]));
        return mapElements(d, order.keys(), (el) => ({ ...el, z: order.get(el.id)! }));
      });
    },
    [update],
  );

  /** Colour and stroke from the dock also restyle the selection. */
  const restyle = useCallback(
    (fn: (el: PageElement) => PageElement | null) => {
      const ids = state.current.selection;
      if (!ids.length) return;
      update((d) => mapElements(d, ids, (el) => fn(el) ?? el));
    },
    [update],
  );

  /* ----------------------------- Navigation ------------------------------ */

  const scrollToPage = useCallback((id: string, behavior: ScrollBehavior = "smooth") => {
    pageRefs.current.get(id)?.scrollIntoView({ behavior, block: "start" });
    setActiveId(id);
  }, []);
  const scrollToPageRef = useRef(scrollToPage);

  // After adding/duplicating, scroll to the new page once it's in the DOM.
  useLayoutEffect(() => {
    const id = pendingScroll.current;
    if (id && pageRefs.current.has(id)) {
      pendingScroll.current = null;
      scrollToPage(id);
    }
  }, [pages, scrollToPage]);

  // The active page is the one crossing the upper third of the viewport.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let frame = 0;
    const updateActive = () => {
      frame = 0;
      const line = el.getBoundingClientRect().top + el.clientHeight / 3;
      let current = pages[0]?.id;
      for (const page of pages) {
        const node = pageRefs.current.get(page.id);
        if (node && node.getBoundingClientRect().top <= line) current = page.id;
      }
      if (current) setActiveId(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(updateActive);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [pages]);

  /* -------------------------------- Pages -------------------------------- */

  const insertPageAfter = useCallback(
    (afterId: string | undefined, page: NotebookDoc["pages"][number], els: PageElement[] = []) => {
      pendingScroll.current = page.id;
      update((d) => {
        const at = afterId ? d.pages.findIndex((p) => p.id === afterId) : -1;
        const nextPages = at === -1 ? [...d.pages, page] : [...d.pages.slice(0, at + 1), page, ...d.pages.slice(at + 1)];
        return { pages: nextPages, elements: els.length ? [...d.elements, ...els] : d.elements };
      });
    },
    [update],
  );

  const addPage = useCallback((afterId?: string) => insertPageAfter(afterId, { id: newId(), template: notebook.template }), [insertPageAfter, notebook.template]);

  const duplicatePage = useCallback(
    (id: string) => {
      const source = pages.find((p) => p.id === id);
      if (!source) return;
      // The copy starts from the template's own design: the backend keeps template edits per page.
      const copy = { id: newId(), template: source.template };
      insertPageAfter(id, copy, cloneElements(elementsByPage.get(id) ?? [], copy.id, 0, 0));
    },
    [pages, elementsByPage, insertPageAfter],
  );

  const deletePage = useCallback(
    (id: string) => {
      const index = pages.findIndex((p) => p.id === id);
      if (index === -1 || pages.length <= 1) return;
      const removed = pages[index];
      const removedEls = elementsByPage.get(id) ?? [];
      api.endEdit();
      update((d) => ({ pages: d.pages.filter((p) => p.id !== id), elements: d.elements.filter((el) => el.pageId !== id) }));
      if (activePageId === id) setActiveId(pages[index + 1]?.id ?? pages[index - 1].id);
      toast.add({
        title: `Page ${index + 1} deleted`,
        description: `${templateInfo(removed.template, customTemplates).name} page${removedEls.length ? ` · ${removedEls.length} item${removedEls.length === 1 ? "" : "s"}` : ""}`,
        actionProps: {
          children: "Undo",
          onClick: () => {
            pendingScroll.current = removed.id;
            update((d) => {
              if (d.pages.some((p) => p.id === removed.id)) return d;
              const at = Math.min(index, d.pages.length);
              // Restored as a new page on the backend, which no longer has its template edits.
              return { pages: [...d.pages.slice(0, at), { id: removed.id, template: removed.template }, ...d.pages.slice(at)], elements: [...d.elements, ...removedEls] };
            });
          },
        },
      });
    },
    [pages, elementsByPage, activePageId, api, update, customTemplates],
  );

  const changeTemplate = useCallback(
    (id: string, template: TemplateKey) =>
      // The backend drops a page's template edits when its template changes, so they go here too.
      update((d) => ({ ...d, pages: d.pages.map((p) => (p.id === id ? { id: p.id, template } : p)) })),
    [update],
  );

  /* --------------------------------- Zoom -------------------------------- */

  const fitWidth = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setZoom(clampZoom(Math.min(1.5, (el.clientWidth - FIT_GUTTER) / PAGE_WIDTH)));
  }, []);

  const stepZoom = useCallback((dir: 1 | -1) => {
    setZoom((z) => {
      const next = dir > 0 ? ZOOM_STEPS.find((s) => s > z + 0.001) : [...ZOOM_STEPS].reverse().find((s) => s < z - 0.001);
      return next ?? z;
    });
  }, []);

  // Start with the sidebar closed and the page fitted on narrow screens.
  useEffect(() => {
    const el = scrollRef.current;
    const narrow = el && el.clientWidth - FIT_GUTTER < PAGE_WIDTH;
    if (!isMobile() && !narrow) return;
    const frame = requestAnimationFrame(() => {
      if (isMobile()) setSidebarOpen(false);
      if (narrow) fitWidth();
    });
    return () => cancelAnimationFrame(frame);
  }, [fitWidth]);

  /* --------------------------- Drawing settings -------------------------- */

  // Restore after mount so the server render and first client render match.
  useEffect(() => {
    let saved: unknown = null;
    try {
      saved = JSON.parse(window.localStorage.getItem(TOOL_SETTINGS_KEY) ?? "null");
    } catch {
      // Storage blocked or malformed: keep defaults.
    }
    if (!saved) return;
    const frame = requestAnimationFrame(() => setToolSettings(parseToolSettings(saved)));
    return () => cancelAnimationFrame(frame);
  }, []);

  const changeToolSettings = useCallback((next: ToolSettings) => {
    setToolSettings(next);
    try {
      window.localStorage.setItem(TOOL_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Not persisted this time; the setting still applies for this session.
    }
  }, []);

  /* ------------------------------ Shortcuts ------------------------------ */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = isTyping(e.target);
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const s = state.current;

      if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        stepZoom(1);
        return;
      }
      if (mod && e.key === "-") {
        e.preventDefault();
        stepZoom(-1);
        return;
      }
      if (mod && e.key === "0") {
        e.preventDefault();
        setZoom(1);
        return;
      }
      if (mod && key === "j") {
        e.preventDefault();
        if (!readOnly) setAgentOpen((o) => !o);
        return;
      }
      if (mod && e.shiftKey && key === "m") {
        e.preventDefault();
        if (!readOnly) toggleVoiceRef.current();
        return;
      }
      if (mod && e.key === "\\") {
        e.preventDefault();
        setSidebarOpen((o) => !o);
        return;
      }

      if (typing) {
        // Inside a text box: native editing, except Esc (and ⌘Enter) finish editing.
        if (s.editingId && (e.key === "Escape" || (mod && e.key === "Enter"))) {
          e.preventDefault();
          api.endEdit();
        }
        return;
      }

      if (readOnly) {
        // View only: panning is the one canvas shortcut.
        if (e.key === " " && !mod) {
          e.preventDefault();
          if (!e.repeat) setSpaceHeld(true);
        }
        return;
      }

      if (mod && key === "z") {
        e.preventDefault();
        api.endEdit();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === "a") {
        e.preventDefault();
        api.select(s.doc.elements.filter((el) => el.pageId === activePage.current).map((el) => el.id));
        return;
      }
      if (mod && key === "d") {
        e.preventDefault();
        duplicateSelection();
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === " ") {
        e.preventDefault();
        if (!e.repeat) setSpaceHeld(true);
        return;
      }
      if (e.key === "Escape") {
        // Inside a tray popover, Esc only closes the popover.
        if (e.target instanceof HTMLElement && e.target.closest('[role="dialog"]')) return;
        if (s.editingId) api.endEdit();
        else if (s.selection.length) api.select([]);
        else api.setTool("select");
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && s.selection.length) {
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (e.key === "Enter" && s.selection.length === 1) {
        const el = s.doc.elements.find((x) => x.id === s.selection[0]);
        if (el && EDITABLE.has(el.type)) {
          e.preventDefault();
          api.beginEdit(el.id);
        }
        return;
      }
      if (e.key.startsWith("Arrow") && s.selection.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        update((d) => mapElements(d, withAttachedNotes(d, s.selection), (el) => ({ ...el, x: el.x + dx, y: el.y + dy })));
        return;
      }

      const tools: Record<string, WorkspaceTool> = { v: "select", l: "lasso", t: "text", n: "sticky", s: "shape", a: "ai", p: "pen", b: "pencil", c: "chalk", h: "highlighter", e: "eraser" };
      const next = tools[key];
      if (!next) return;
      if (DRAWING_TOOLS.has(next)) api.select([]);
      if (next === "shape" && s.tool === "shape") {
        setShapeKind((k) => SHAPE_KINDS[(SHAPE_KINDS.indexOf(k) + 1) % SHAPE_KINDS.length]);
      }
      api.setTool(next);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") setSpaceHeld(false);
    };
    const onBlur = () => setSpaceHeld(false);

    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [api, stepZoom, undo, redo, update, deleteSelection, duplicateSelection, readOnly]);

  /* ------------------------------ Clipboard ------------------------------ */

  useEffect(() => {
    const copy = (e: ClipboardEvent) => {
      if (isTyping(e.target) || !e.clipboardData) return false;
      const s = state.current;
      const els = s.doc.elements.filter((el) => s.selection.includes(el.id));
      if (!els.length) return false;
      const json = JSON.stringify({ v: 1, elements: els });
      const text = plainText(els) || `${els.length} notebook item${els.length === 1 ? "" : "s"}`;
      e.clipboardData.setData("text/plain", text);
      e.clipboardData.setData(CLIP_TYPE, json);
      e.preventDefault();
      internalClipboard = { text, json };
      pasteCount.current = 0;
      return true;
    };

    const onCut = (e: ClipboardEvent) => {
      if (readOnly) return;
      if (copy(e)) deleteSelection();
    };

    const onPaste = (e: ClipboardEvent) => {
      if (readOnly || isTyping(e.target) || !e.clipboardData) return;
      const dt = e.clipboardData;
      const pageId = activePage.current;

      const files = [...dt.files];
      if (files.length) {
        e.preventDefault();
        api.uploadFiles(files);
        return;
      }

      const text = dt.getData("text/plain");
      let json = dt.getData(CLIP_TYPE);
      if (!json && internalClipboard && internalClipboard.text === text) json = internalClipboard.json;

      if (json) {
        try {
          const parsed = (JSON.parse(json) as { elements?: unknown[] }).elements ?? [];
          const els = parsed.map((x) => elementSchema.safeParse(x)).filter((r) => r.success).map((r) => r.data as PageElement);
          if (els.length) {
            e.preventDefault();
            const samePage = els.every((el) => el.pageId === pageId);
            pasteCount.current += 1;
            api.create(cloneElements(els, pageId, samePage ? 24 * pasteCount.current : 0, topZ(state.current.doc, pageId)));
            return;
          }
        } catch {
          // Not ours after all; fall through to plain text.
        }
      }

      const trimmed = text.trim();
      if (!trimmed) return;
      e.preventDefault();
      if (URL_RE.test(trimmed) && !/\s/.test(trimmed)) {
        insertLink(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
        return;
      }
      const s = state.current;
      const longest = Math.max(...trimmed.split("\n").map((l) => l.length));
      const size = { w: Math.min(560, Math.max(160, longest * 9 + 16)), h: DEFAULT_SIZE.text.h };
      api.create([makeElement("text", pageId, freeSpot(s.doc, pageId, centredAt(visibleCenter(pageId), size)), { text: trimmed.slice(0, 20_000), color: s.ink, size: s.textSize }, topZ(s.doc, pageId), size)]);
    };

    window.addEventListener("copy", copy);
    window.addEventListener("cut", onCut);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("copy", copy);
      window.removeEventListener("cut", onCut);
      window.removeEventListener("paste", onPaste);
    };
  }, [api, deleteSelection, insertLink, visibleCenter, readOnly]);

  /* --------------------------------- Pan --------------------------------- */

  function onPanStart(e: React.PointerEvent<HTMLElement>) {
    if (!(panning || e.button === 1)) return;
    const el = scrollRef.current;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    setDragPanning(true);
    const move = (ev: PointerEvent) => {
      el.scrollLeft = start.left - (ev.clientX - start.x);
      el.scrollTop = start.top - (ev.clientY - start.y);
    };
    const up = () => {
      setDragPanning(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  /* -------------------------------- Render ------------------------------- */

  const activeIndex = Math.max(0, pages.findIndex((p) => p.id === activePageId));

  const agentPanel = (
    <AgentPanel
      chat={chat}
      pageElements={elementsByPage.get(activePageId) ?? EMPTY}
      pageNumber={activeIndex + 1}
      pending={pendingRun}
      onKeep={keepAgentRun}
      onDiscard={discardAgentRun}
      onInsert={insertFromChat}
      onClose={() => setAgentOpen(false)}
    />
  );
  const selectedEls = useMemo(() => doc.elements.filter((el) => selectionSet.has(el.id)), [doc.elements, selectionSet]);

  const changeTool = useCallback(
    (t: WorkspaceTool) => {
      api.endEdit();
      // Drawing over a selection would leave its handles in the way.
      if (DRAWING_TOOLS.has(t)) api.select([]);
      api.setTool(t);
    },
    [api],
  );

  return (
    <WorkspaceContext.Provider value={api}>
      <TooltipProvider delay={500}>
        <Toaster>
          <UserRealtime />
          <div className="flex h-svh flex-col overflow-hidden bg-background text-foreground">
            <InkDefs />
            <WorkspaceHeader
              notebookId={notebook.id}
              title={notebook.title}
              emoji={notebook.emoji}
              role={notebook.role}
              onShare={() => setShareOpen(true)}
              onExport={() => setExportOpen(true)}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((o) => !o)}
              tool={tool}
              onToolChange={changeTool}
              zoom={zoom}
              onZoomIn={() => stepZoom(1)}
              onZoomOut={() => stepZoom(-1)}
              onZoomTo={(z) => setZoom(clampZoom(z))}
              onFitWidth={fitWidth}
              onAddPage={() => addPage(activePageId)}
              saveStatus={save.status}
              onRetrySave={() => void save.saveNow()}
              onUpload={(files) => api.uploadFiles(files)}
              onInsert={insert}
              onInsertLink={(url) => insertLink(url)}
              agentOpen={agentOpen}
              onToggleAgent={() => setAgentOpen((o) => !o)}
              voiceStatus={voice.status}
              onToggleVoice={toggleVoice}
            />

            <div className="relative flex min-h-0 flex-1">
            <ResizablePanelGroup orientation="horizontal" className="min-h-0">
            <ResizablePanel id="notebook" minSize={360}>
            <div className="relative flex h-full min-h-0">
              <PageSidebar
                open={sidebarOpen}
                pages={pages}
                elementsByPage={elementsByPage}
                activeId={activePageId}
                onSelect={(id) => {
                  scrollToPage(id);
                  if (isMobile()) setSidebarOpen(false);
                }}
                onAddAfter={addPage}
                onDuplicate={duplicatePage}
                onDelete={deletePage}
                onChangeTemplate={changeTemplate}
                onClose={() => setSidebarOpen(false)}
                readOnly={readOnly}
              />

              <div className="relative min-w-0 flex-1">
                <main
                  ref={scrollRef}
                  aria-label="Notebook pages"
                  data-tool={tool}
                  onPointerDownCapture={onPanStart}
                  className={cn(
                    "absolute inset-0 overflow-auto overscroll-contain bg-zinc-100/80 [scrollbar-gutter:stable] dark:bg-zinc-950",
                    panning && (dragPanning ? "cursor-grabbing" : "cursor-grab"),
                    panning && "select-none **:cursor-[inherit]",
                  )}
                >
                  {/* w-max + min-w-full keeps wide (zoomed-in) pages scrollable instead of clipped. */}
                  <div className="flex w-max min-w-full flex-col items-center gap-10 px-6 pt-10 pb-44">
                    {pages.map((page, i) => (
                      <section
                        key={page.id}
                        ref={(node) => {
                          if (node) pageRefs.current.set(page.id, node as HTMLDivElement);
                          else pageRefs.current.delete(page.id);
                        }}
                        aria-label={`Page ${i + 1} of ${pages.length}`}
                        className="flex scroll-mt-8 flex-col items-center gap-3"
                      >
                        {/* View only: the page is shown but takes no input (pan and scroll still work). */}
                        <div inert={readOnly} className={cn("contents", readOnly && "[&_.touch-none]:touch-auto")}>
                        <PageCanvas
                          page={page}
                          active={page.id === activePageId}
                          zoom={zoom}
                          tool={tool}
                          elements={elementsByPage.get(page.id) ?? EMPTY}
                          selection={selectionSet}
                          editingId={editingId}
                          pending={pendingByPage.get(page.id)}
                          pendingNotes={pendingNotesByPage.get(page.id)}
                        />
                        </div>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {i + 1} <span className="text-muted-foreground/60">/ {pages.length}</span>
                        </p>
                      </section>
                    ))}

                    {!readOnly && <button
                      type="button"
                      onClick={() => addPage()}
                      style={{ width: PAGE_WIDTH * zoom }}
                      className="flex h-14 max-w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 text-sm font-medium text-muted-foreground transition-colors outline-none hover:border-brand-accent/70 hover:bg-brand-accent/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 dark:border-zinc-700"
                    >
                      <HugeiconsIcon icon={Add01Icon} size={16} strokeWidth={2} />
                      Add page
                    </button>}
                  </div>
                </main>

                {/* While a creation tool is active, the toolbar would sit where you're about to draw. */}
                {!readOnly && selectedEls.length > 0 && !dragPanning && (tool === "select" || tool === "lasso" || !!editingId) && (
                  <SelectionToolbar
                    elements={selectedEls}
                    editing={!!editingId}
                    scrollEl={scrollRef}
                    onDuplicate={duplicateSelection}
                    onDelete={deleteSelection}
                    onBringToFront={() => restack("front")}
                    onSendToBack={() => restack("back")}
                  />
                )}

                {!readOnly && tool === "ai" && selectedEls.length > 0 && !dragPanning && !editingId && (
                  <AiPopover
                    elements={selectedEls}
                    scrollEl={scrollRef}
                    onExplain={() => void aiCursor.explain()}
                    onAsk={aiCursor.ask}
                    onClear={() => api.select([])}
                  />
                )}
                {!readOnly && tool === "ai" && selectedEls.length === 0 && voice.status === "idle" && (
                  <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-4">
                    <p role="status" className="rounded-full border border-brand-accent/30 bg-background/90 px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur">
                      Click something, or drag around several things, to use AI on them
                    </p>
                  </div>
                )}

                {/* Floating chrome over the scroll area */}
                {!readOnly && <TrayDock>
                  {(dock, handle) => (
                    <ToolTray
                      dock={dock}
                      handle={handle}
                      tool={tool}
                      onToolChange={changeTool}
                      settings={toolSettings}
                      onSettings={changeToolSettings}
                      shapeKind={shapeKind}
                      onShapeKind={setShapeKind}
                      ink={ink}
                      onInk={(color) => {
                        setInk(color);
                        restyle((el) => (el.type === "text" || el.type === "shape" ? ({ ...el, data: { ...el.data, color } } as PageElement) : null));
                      }}
                      stroke={stroke}
                      onStroke={(w) => {
                        setStroke(w);
                        restyle((el) => (el.type === "shape" ? { ...el, data: { ...el.data, stroke: w } } : null));
                      }}
                      stickyColor={stickyColor}
                      onStickyColor={(color) => {
                        setStickyColor(color);
                        restyle((el) => (el.type === "sticky" ? { ...el, data: { ...el.data, color } } : null));
                      }}
                      canUndo={history.canUndo}
                      canRedo={history.canRedo}
                      onUndo={() => {
                        api.endEdit();
                        undo();
                      }}
                      onRedo={() => {
                        api.endEdit();
                        redo();
                      }}
                    />
                  )}
                </TrayDock>}
                {!readOnly && voice.status !== "idle" && (
                  <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-4">
                    <VoiceRecorder voice={voice} language={voiceLanguage} onLanguage={changeVoiceLanguage} />
                  </div>
                )}
                <div className="pointer-events-none absolute bottom-6 left-5 hidden rounded-full border bg-background/90 px-3 py-1 text-xs font-medium text-muted-foreground tabular-nums shadow-sm backdrop-blur xl:block">
                  Page {activeIndex + 1} of {pages.length}
                </div>
              </div>
            </div>
            </ResizablePanel>
            {agentOpen && !readOnly && !isMobileLayout && (
              <>
                <ResizableHandle withHandle />
                <ResizablePanel id="agent" defaultSize={400} minSize={320} maxSize="60%">
                  {agentPanel}
                </ResizablePanel>
              </>
            )}
            </ResizablePanelGroup>
            {agentOpen && !readOnly && isMobileLayout && <div className="absolute inset-0 z-40">{agentPanel}</div>}
            </div>
            <ShareDialog
              open={shareOpen}
              onOpenChange={setShareOpen}
              notebookId={notebook.id}
              title={notebook.title}
              role={notebook.role}
              canInvite={canInvite}
            />
            <ExportDialog
              open={exportOpen}
              onOpenChange={setExportOpen}
              title={notebook.title}
              pages={pages}
              elementsByPage={elementsByPage}
              currentPageId={activePageId}
              currentPageNumber={activeIndex + 1}
            />
          </div>
        </Toaster>
      </TooltipProvider>
    </WorkspaceContext.Provider>
  );
}

const EMPTY: PageElement[] = [];
