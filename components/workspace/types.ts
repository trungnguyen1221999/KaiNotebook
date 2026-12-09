import type { NotebookPage } from "@/lib/notebooks/elements";

/** A page in the open notebook. */
export type WorkspacePage = NotebookPage;

export type WorkspaceTool = "select" | "hand" | "lasso" | "ai" | "text" | "sticky" | "shape" | "pen" | "pencil" | "chalk" | "highlighter" | "eraser";

/** Tools that draw or erase ink. */
export const DRAWING_TOOLS = new Set<WorkspaceTool>(["pen", "pencil", "chalk", "highlighter", "eraser"]);

export const ZOOM_STEPS = [0.25, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2] as const;
