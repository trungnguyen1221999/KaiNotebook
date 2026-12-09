"use client";

import { EditableText } from "@/components/workspace/elements/element-view";
import { patchData } from "@/components/workspace/use-notebook-doc";
import { useWorkspace } from "@/components/workspace/workspace-context";
import type { ElementOf } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

/** A simple grid; the first row is the header. Rows and columns are added from the selection toolbar. */
export function TableBody({ el, editing }: { el: ElementOf<"table">; editing: boolean }) {
  const ws = useWorkspace();
  const { rows } = el.data;

  const setCell = (r: number, c: number, value: string) =>
    ws.update(
      (d) =>
        patchData<ElementOf<"table">>(d, el.id, {
          rows: rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? value : cell)) : row)),
        }),
      { record: false },
    );

  return (
    <div className="overflow-hidden rounded-lg border border-zinc-300 bg-white text-[14px] shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <table className="w-full table-fixed border-collapse">
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className={cn(r === 0 ? "bg-zinc-50 font-semibold dark:bg-zinc-800/70" : "", "border-zinc-200 dark:border-zinc-700/80 [&:not(:last-child)]:border-b")}>
              {row.map((cell, c) => (
                <td key={c} className="border-zinc-200 align-top dark:border-zinc-700/80 [&:not(:last-child)]:border-r">
                  <EditableText
                    value={cell}
                    editing={editing}
                    autoFocus={editing && r === 0 && c === 0}
                    onChange={(v) => setCell(r, c, v)}
                    className="min-h-9 px-2.5 py-2 leading-snug"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
