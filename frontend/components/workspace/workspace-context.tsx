"use client";

import { createContext, useContext } from "react";

import type { DocUpdate, UpdateOptions } from "@/components/workspace/use-notebook-doc";
import type { WorkspaceTool } from "@/components/workspace/types";
import type { InkColor, NotebookDoc, PageElement, ShapeKind, StickyColor, TextSize } from "@/lib/notebooks/elements";
import type { ToolSettings } from "@/lib/notebooks/ink";

/** The latest workspace state, readable from event handlers without re-rendering. */
export type WorkspaceSnapshot = {
  doc: NotebookDoc;
  tool: WorkspaceTool;
  zoom: number;
  selection: string[];
  editingId: string | null;
  panning: boolean;
  shapeKind: ShapeKind;
  ink: InkColor;
  stroke: number;
  stickyColor: StickyColor;
  textSize: TextSize;
  /** Per-tool colour, size and mode for pen, pencil, chalk, highlighter and eraser. */
  toolSettings: ToolSettings;
};

export type Point = { x: number; y: number };

/**
 * Stable actions shared by the workspace, its pages and their elements.
 * The object never changes identity, so memoized elements don't re-render
 * when unrelated state changes.
 */
export type WorkspaceApi = {
  getState: () => WorkspaceSnapshot;
  update: (fn: DocUpdate, opts?: UpdateOptions) => void;
  checkpoint: () => void;
  settle: () => void;
  select: (ids: string[]) => void;
  beginEdit: (id: string) => void;
  endEdit: () => void;
  /** Adds elements as one undo step and selects them; `edit` opens the first for typing. */
  create: (els: PageElement[], opts?: { edit?: boolean }) => void;
  setTool: (tool: WorkspaceTool) => void;
  setActivePage: (id: string) => void;
  registerNode: (id: string, node: HTMLElement | null) => void;
  nodeOf: (id: string) => HTMLElement | undefined;
  uploadFiles: (files: File[], at?: { pageId: string; point: Point }) => void;
  refreshLink: (id: string) => void;
  /** Accepts the agent's previewed changes. */
  keepAgentRun: () => void;
  /** Removes the agent's previewed changes (one undo step when nothing came after). */
  discardAgentRun: () => void;
  /** Changes a template area's text on a page (null restores the default). Saved by the backend. */
  renameSlot: (pageId: string, key: string, label: string | null) => void;
  /** Removes a template area from a page; the toast offers to bring it back. Saved by the backend. */
  removeSlot: (pageId: string, key: string) => void;
  /** Moves a template area to `x`/`y` pixels away from where the template prints it. Saved by the backend. */
  moveSlot: (pageId: string, key: string, x: number, y: number) => void;
};

export const WorkspaceContext = createContext<WorkspaceApi | null>(null);

export function useWorkspace() {
  const api = useContext(WorkspaceContext);
  if (!api) throw new Error("useWorkspace must be used inside the notebook workspace.");
  return api;
}
