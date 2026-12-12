"use client";

import "katex/dist/katex.min.css";

import { memo, useMemo, useState } from "react";
import katex from "katex";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons";

import { parseMarkdown, tokenizeInline, type MdBlock } from "@/lib/notebooks/markdown";
import { cn } from "@/lib/utils";

function math(latex: string, display: boolean) {
  // KaTeX escapes its input and ignores \href etc. without `trust`.
  return katex.renderToString(latex, { displayMode: display, throwOnError: false, output: "html" });
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {tokenizeInline(text).map((t, i) => {
        switch (t.kind) {
          case "bold":
            return (
              <strong key={i} className="font-semibold">
                <Inline text={t.text} />
              </strong>
            );
          case "italic":
            return <em key={i}>{t.text}</em>;
          case "code":
            return (
              <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
                {t.text}
              </code>
            );
          case "math":
            return <span key={i} dangerouslySetInnerHTML={{ __html: math(t.text, false) }} />;
          case "link":
            return /^https?:\/\//i.test(t.href) ? (
              <a key={i} href={t.href} target="_blank" rel="noreferrer noopener" className="text-brand-accent underline underline-offset-2">
                {t.text}
              </a>
            ) : (
              <span key={i}>{t.text}</span>
            );
          default:
            return <span key={i}>{t.text}</span>;
        }
      })}
    </>
  );
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="overflow-hidden rounded-lg border bg-muted/40">
      <div className="flex h-8 items-center justify-between border-b px-3 text-xs text-muted-foreground">
        <span className="font-mono">{language}</span>
        <button
          type="button"
          aria-label="Copy code"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="flex size-6 items-center justify-center rounded-md transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} size={14} strokeWidth={1.75} />
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Block({ block }: { block: MdBlock }) {
  switch (block.kind) {
    case "heading":
      return (
        <p className={cn("font-semibold tracking-tight text-foreground", block.level === 1 ? "text-base" : "text-[0.95rem]")}>
          <Inline text={block.text} />
        </p>
      );
    case "paragraph":
      return (
        <p className="whitespace-pre-wrap">
          <Inline text={block.text} />
        </p>
      );
    case "list": {
      const Tag = block.style === "number" ? "ol" : "ul";
      return (
        <Tag className={cn("space-y-1 pl-5", block.style === "number" ? "list-decimal" : block.style === "check" ? "list-none pl-1" : "list-disc")}>
          {block.items.map((it, i) => (
            <li key={i} style={{ marginLeft: it.depth * 16 }}>
              {block.style === "check" && (
                <span aria-hidden className={cn("mr-1.5 inline-block size-3 rounded-[3px] border align-[-1px]", it.checked && "border-brand bg-brand")} />
              )}
              <Inline text={it.text} />
            </li>
          ))}
        </Tag>
      );
    }
    case "table":
      return (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60">
              <tr>
                {block.rows[0].map((c, i) => (
                  <th key={i} className="px-2.5 py-1.5 font-semibold">
                    <Inline text={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.slice(1).map((r, i) => (
                <tr key={i} className="border-t">
                  {r.map((c, j) => (
                    <td key={j} className="px-2.5 py-1.5 align-top">
                      <Inline text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "code":
      return <CodeBlock code={block.code} language={block.language} />;
    case "equation":
      return <div className="overflow-x-auto overflow-y-hidden [&_.katex-display]:my-1" dangerouslySetInnerHTML={{ __html: math(block.latex, true) }} />;
    case "quote":
      return (
        <blockquote className="rounded-r-lg border-l-2 border-amber-400 bg-amber-100/50 px-3 py-2 whitespace-pre-wrap text-amber-950 dark:bg-amber-300/10 dark:text-amber-50">
          <Inline text={block.text} />
        </blockquote>
      );
  }
}

/** Renders an agent reply. Parsing is cheap enough to redo on each streamed chunk. */
export const AgentMarkdown = memo(function AgentMarkdown({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div className="flex flex-col gap-2.5 text-sm leading-relaxed">
      {blocks.map((b, i) => (
        <Block key={i} block={b} />
      ))}
    </div>
  );
});
