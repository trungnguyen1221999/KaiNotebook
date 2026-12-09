import { CODE_LANGUAGES } from "@/lib/notebooks/elements";

/**
 * A small Markdown block parser for agent replies. It understands the subset
 * that maps onto notebook elements: headings, paragraphs, lists (bullet,
 * numbered, task), tables, fenced code, display math and quotes.
 */

export type MdBlock =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; style: "bullet" | "number" | "check"; items: { text: string; checked?: boolean; depth: number }[] }
  | { kind: "table"; rows: string[][] }
  | { kind: "code"; language: string; code: string }
  | { kind: "equation"; latex: string }
  | { kind: "quote"; text: string };

const FENCE = /^\s*(```|~~~)\s*([\w+#-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const NUMBER = /^(\s*)\d+[.)]\s+(.*)$/;
const TASK = /^\[( |x|X)\]\s+(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

const LANGUAGE_ALIASES: Record<string, string> = {
  ts: "typescript",
  js: "javascript",
  jsx: "javascript",
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  yml: "yaml",
  md: "markdown",
  htm: "html",
  postgres: "sql",
  postgresql: "sql",
};

export function codeLanguage(lang: string) {
  const l = lang.trim().toLowerCase();
  const mapped = LANGUAGE_ALIASES[l] ?? l;
  return (CODE_LANGUAGES as readonly string[]).includes(mapped) ? mapped : "markdown";
}

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));

export function parseMarkdown(source: string): MdBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let para: string[] = [];

  const flush = () => {
    if (para.length) blocks.push({ kind: "paragraph", text: para.join("\n").trim() });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Fenced code (an unclosed fence runs to the end, so streaming replies render).
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      i++;
      while (i < lines.length && !new RegExp(`^\\s*${fence[1]}\\s*$`).test(lines[i])) body.push(lines[i++]);
      blocks.push({ kind: "code", language: codeLanguage(fence[2] || ""), code: body.join("\n") });
      continue;
    }

    // Display math: $$…$$ or \[…\], on one line or several.
    const trimmed = line.trim();
    if (trimmed.startsWith("$$") || trimmed.startsWith("\\[")) {
      flush();
      const close = trimmed.startsWith("$$") ? "$$" : "\\]";
      const rest = trimmed.slice(2);
      if (rest.trimEnd().endsWith(close) && rest.trim().length >= close.length) {
        blocks.push({ kind: "equation", latex: rest.trimEnd().slice(0, -close.length).trim() });
        continue;
      }
      const body = [rest];
      i++;
      while (i < lines.length && !lines[i].trim().endsWith(close)) body.push(lines[i++]);
      if (i < lines.length) body.push(lines[i].trim().slice(0, -close.length));
      blocks.push({ kind: "equation", latex: body.join("\n").trim() });
      continue;
    }

    if (!trimmed) {
      flush();
      continue;
    }
    if (HR.test(line)) {
      flush();
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", level: Math.min(3, heading[1].length) as 1 | 2 | 3, text: heading[2] });
      continue;
    }

    // Tables need a header row followed by a separator row.
    if (TABLE_ROW.test(line) && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      flush();
      const rows = [splitRow(line)];
      i += 2;
      while (i < lines.length && TABLE_ROW.test(lines[i])) rows.push(splitRow(lines[i++]));
      i--;
      const width = Math.max(...rows.map((r) => r.length));
      blocks.push({ kind: "table", rows: rows.map((r) => [...r, ...Array(width - r.length).fill("")]) });
      continue;
    }

    if (BULLET.test(line) || NUMBER.test(line)) {
      flush();
      const items: { text: string; checked?: boolean; depth: number }[] = [];
      let style: "bullet" | "number" | "check" | null = null;
      while (i < lines.length) {
        const l = lines[i];
        const m = BULLET.exec(l) ?? NUMBER.exec(l);
        if (m) {
          const numbered = !BULLET.test(l);
          const task = TASK.exec(m[2]);
          const itemStyle = task ? "check" : numbered ? "number" : "bullet";
          // A top-level item of another kind starts a new list.
          if (style && itemStyle !== style && !m[1].length) break;
          style ??= itemStyle;
          items.push({
            text: task ? task[2] : m[2],
            checked: task ? task[1].toLowerCase() === "x" : undefined,
            depth: Math.floor(m[1].replace(/\t/g, "  ").length / 2),
          });
          i++;
        } else if (l.trim() && /^\s{2,}/.test(l) && items.length) {
          // Continuation of the previous item.
          items[items.length - 1].text += ` ${l.trim()}`;
          i++;
        } else break;
      }
      i--;
      blocks.push({ kind: "list", style: style ?? "bullet", items });
      continue;
    }

    if (/^\s*>/.test(line)) {
      flush();
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ""));
      i--;
      blocks.push({ kind: "quote", text: body.join("\n").trim() });
      continue;
    }

    para.push(line);
  }
  flush();
  return blocks;
}

/** Removes inline Markdown (bold, italics, code, links) for plain-text elements. */
export function stripInline(text: string) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(?<![\w*])([*_])(?!\s)(.+?)(?<!\s)\1(?![\w*])/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\\([\\`*_{}[\]()#+\-.!|])/g, "$1");
}

export type InlineToken = { kind: "text" | "bold" | "italic" | "code" | "math"; text: string } | { kind: "link"; text: string; href: string };

/** Splits a line into inline runs for rendering in the chat. */
export function tokenizeInline(text: string): InlineToken[] {
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\[[^\]]+\]\([^)\s]+\))|(\$[^$\n]+\$)|((?<![\w*])\*(?!\s)[^*]+?(?<!\s)\*(?![\w*])|(?<!\w)_(?!\s)[^_]+?(?<!\s)_(?!\w))/g;
  const out: InlineToken[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    const s = m[0];
    if (m[1]) out.push({ kind: "code", text: s.slice(1, -1) });
    else if (m[2]) out.push({ kind: "bold", text: s.slice(2, -2) });
    else if (m[3]) {
      const lm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(s)!;
      out.push({ kind: "link", text: lm[1], href: lm[2] });
    } else if (m[4]) out.push({ kind: "math", text: s.slice(1, -1) });
    else out.push({ kind: "italic", text: s.slice(1, -1) });
    last = m.index + s.length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}
