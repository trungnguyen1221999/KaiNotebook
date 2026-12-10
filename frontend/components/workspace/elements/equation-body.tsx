"use client";

import "katex/dist/katex.min.css";

import { useLayoutEffect, useMemo, useRef } from "react";
import katex from "katex";

import { patchData } from "@/components/workspace/use-notebook-doc";
import { useWorkspace } from "@/components/workspace/workspace-context";
import type { ElementOf } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

/** A display-mode KaTeX equation. While editing, the LaTeX source shows under a live preview. */
export function EquationBody({ el, editing }: { el: ElementOf<"equation">; editing: boolean }) {
  const ws = useWorkspace();
  const { latex } = el.data;

  const rendered = useMemo(() => {
    try {
      return { html: katex.renderToString(latex || "\\square", { displayMode: true, throwOnError: true, output: "html" }), error: null };
    } catch (err) {
      return {
        html: katex.renderToString(latex, { displayMode: true, throwOnError: false, output: "html" }),
        error: err instanceof Error ? err.message.replace(/^KaTeX parse error: /, "") : "Invalid LaTeX",
      };
    }
  }, [latex]);

  return (
    <div
      className={cn(
        "rounded-xl px-4 py-2 text-zinc-900 transition-colors dark:text-zinc-100",
        editing && "bg-white shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700",
      )}
    >
      <div
        className="overflow-x-auto overflow-y-hidden text-[20px] [&_.katex-display]:my-2"
        // KaTeX output from the user's own LaTeX; KaTeX escapes text and ignores \href etc. without `trust`.
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
      {editing && (
        <div className="mt-1 border-t border-zinc-200 pt-2 pb-1 dark:border-zinc-700">
          <LatexInput value={latex} onChange={(v) => ws.update((d) => patchData<ElementOf<"equation">>(d, el.id, { latex: v }), { record: false })} />
          <p className={cn("mt-1 text-[11px]", rendered.error ? "text-rose-600 dark:text-rose-400" : "text-zinc-400 dark:text-zinc-500")}>
            {rendered.error ?? "LaTeX · press Esc when you're done"}
          </p>
        </div>
      )}
    </div>
  );
}

function LatexInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.select();
  }, []);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={Math.min(6, Math.max(1, value.split("\n").length))}
      spellCheck={false}
      aria-label="LaTeX source"
      onChange={(e) => onChange(e.target.value)}
      className="block w-full resize-none bg-transparent font-mono text-[13px] leading-relaxed text-zinc-700 outline-none dark:text-zinc-300"
    />
  );
}
