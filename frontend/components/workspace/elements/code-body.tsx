"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons";

import { patchData } from "@/components/workspace/use-notebook-doc";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { useHighlightedCode } from "@/hooks/use-highlighted-code";
import { CODE_LANGUAGES, type ElementOf } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

const LINE = "leading-[1.6] text-[13px] font-mono";

/**
 * A syntax-highlighted code block. While editing, a transparent textarea sits
 * exactly over the highlighted text, so typing feels like a plain editor.
 */
export function CodeBody({ el, editing }: { el: ElementOf<"code">; editing: boolean }) {
  const ws = useWorkspace();
  const { code, language } = el.data;
  const lines = useHighlightedCode(code || " ", language);
  const [copied, setCopied] = useState(false);

  const set = (data: Partial<ElementOf<"code">["data"]>, record = false) =>
    ws.update((d) => patchData<ElementOf<"code">>(d, el.id, data), { record });

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex h-9 items-center justify-between border-b border-zinc-200 bg-white/70 pr-1.5 pl-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex items-center gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          <span className="size-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          <span className="size-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>
        <div className="flex items-center gap-1">
          <select
            data-interactive
            aria-label="Language"
            value={language}
            onChange={(e) => set({ language: e.target.value }, !editing)}
            className="h-7 cursor-pointer rounded-md bg-transparent px-1.5 text-xs font-medium text-zinc-500 outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-ring/50 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            {CODE_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-interactive
            aria-label="Copy code"
            onClick={() => {
              void navigator.clipboard?.writeText(code).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="flex size-7 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} size={14} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="relative overflow-x-auto">
        <div className="flex min-w-max">
          <div aria-hidden className={cn(LINE, "py-3 pr-3 pl-3 text-right text-zinc-400 tabular-nums select-none dark:text-zinc-600")}>
            {lines.map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <div className="relative flex-1">
            <pre className={cn(LINE, "py-3 pr-4 whitespace-pre text-zinc-800 dark:text-zinc-200")}>
              {lines.map((line, i) => (
                <div key={i} className="min-h-[1.6em]">
                  {line}
                </div>
              ))}
            </pre>
            {!code && !editing && (
              <span className={cn(LINE, "pointer-events-none absolute top-3 left-0 text-zinc-400 dark:text-zinc-600")}>Double-click to write code</span>
            )}
            {editing && <CodeInput value={code} onChange={(v) => set({ code: v })} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.setSelectionRange(node.value.length, node.value.length);
  }, []);

  return (
    <textarea
      ref={ref}
      value={value}
      spellCheck={false}
      autoCapitalize="off"
      autoComplete="off"
      wrap="off"
      aria-label="Code"
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        // Tab indents instead of leaving the block.
        if (e.key === "Tab" && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          const t = e.currentTarget;
          const { selectionStart: s, selectionEnd: end } = t;
          const next = `${t.value.slice(0, s)}  ${t.value.slice(end)}`;
          onChange(next);
          requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2));
        }
      }}
      className={cn(
        LINE,
        "absolute inset-0 resize-none overflow-hidden bg-transparent py-3 pr-4 whitespace-pre text-transparent caret-zinc-900 outline-none selection:bg-brand-accent/25 dark:caret-zinc-100",
      )}
    />
  );
}
