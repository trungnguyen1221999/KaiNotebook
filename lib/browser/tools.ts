import "server-only";

import { z } from "zod";
import type { ChatCompletionFunctionTool } from "openai/resources/chat/completions";
import type { Page } from "playwright-core";

import type { AgentEvent, TakeoverKind } from "@/lib/agent/protocol";
import { closeSession, hold, openSession, release, resumeSession, type LiveSession } from "@/lib/browser/session";

/**
 * The agent's cloud browser tools. The model sees each page as a compact text
 * snapshot (address, visible text and numbered interactive elements) and acts
 * on elements by number. Every action returns a fresh snapshot, so one model
 * turn is enough per step.
 */

const SNAPSHOT_ELEMENTS = 90;
const SNAPSHOT_TEXT = 4_500;
const READ_CHUNK = 9_000;

const planStep = z.number().int().min(1).max(12).optional().describe("Which step of your plan (1-based) this action works on.");
const ref = z.number().int().min(1).describe("The element's [number] from the latest snapshot.");

const schemas = {
  browser_plan: z.object({
    steps: z.array(z.string().max(120)).min(1).max(8).describe("2–6 short steps, in order, each a few words."),
    current: z.number().int().min(1).max(8).optional().describe("The step you are about to work on (1-based)."),
  }),
  browser_search: z.object({ query: z.string().min(1).max(300), plan_step: planStep }),
  browser_navigate: z.object({ url: z.string().min(1).max(2_000).describe("Full http(s) URL, or a bare domain."), plan_step: planStep }),
  browser_snapshot: z.object({ plan_step: planStep }),
  browser_click: z.object({ ref, plan_step: planStep }),
  browser_type: z.object({
    ref,
    text: z.string().max(5_000),
    submit: z.boolean().optional().describe("Press Enter afterwards (e.g. to run a search)."),
    plan_step: planStep,
  }),
  browser_select: z.object({ ref, option: z.string().max(300).describe("The option's visible text or value."), plan_step: planStep }),
  browser_press: z.object({ key: z.string().max(40).describe('A key or chord, e.g. "Enter", "Escape", "ArrowDown", "Control+A".'), plan_step: planStep }),
  browser_scroll: z.object({
    direction: z.enum(["down", "up", "top", "bottom"]),
    screens: z.number().min(0.25).max(5).optional().describe("How far, in screen heights (default 1)."),
    plan_step: planStep,
  }),
  browser_back: z.object({ plan_step: planStep }),
  browser_read: z.object({
    part: z.number().int().min(1).max(30).optional().describe(`Which ${READ_CHUNK}-character part of the page text to read (default 1).`),
    plan_step: planStep,
  }),
  browser_wait: z.object({ seconds: z.number().min(0.5).max(5) }),
  request_user_takeover: z.object({
    kind: z.enum(["login", "captcha", "verification", "other"]),
    reason: z.string().max(300).describe('One short sentence for the user, e.g. "Sign in to LinkedIn so I can read your messages."'),
  }),
} as const;

type BrowserToolName = keyof typeof schemas;

const DESCRIPTIONS: Record<BrowserToolName, string> = {
  browser_plan: "Before your first browser action, lay out a short plan. Call again only if the plan changes. Shown to the user as a checklist.",
  browser_search: "Search the web (Bing) in the cloud browser and return the results page snapshot.",
  browser_navigate: "Open a URL in the cloud browser. Prefer direct URLs (a site's search or listing URL) over clicking through home pages.",
  browser_snapshot: "Snapshot the current page: address, visible text and numbered interactive elements. Use after the user had control, or when unsure of the page state.",
  browser_click: "Click an element by its [number] from the latest snapshot. Returns the new snapshot.",
  browser_type: "Replace the text of an input, textarea or editable field by its [number], optionally pressing Enter. Never use for passwords or codes.",
  browser_select: "Choose an option in a <select> dropdown by its [number].",
  browser_press: "Press a keyboard key or chord on the page.",
  browser_scroll: "Scroll the page to see more, or to the top/bottom.",
  browser_back: "Go back to the previous page.",
  browser_read: "Read the whole text of the current page (articles, docs, long results) in parts. Use instead of scrolling when you only need the text.",
  browser_wait: "Wait briefly for a slow page to finish loading. Only when a snapshot shows it is still loading.",
  request_user_takeover:
    "Ask the user to take control of the live browser to sign in, solve a CAPTCHA, enter a 2FA/verification code or anything only they should do. Then stop and tell them to press Continue when done.",
};

function asTool(name: BrowserToolName): ChatCompletionFunctionTool {
  const parameters = z.toJSONSchema(schemas[name]) as Record<string, unknown>;
  delete parameters.$schema;
  return { type: "function", function: { name, description: DESCRIPTIONS[name], parameters } };
}

export const BROWSER_TOOLS: ChatCompletionFunctionTool[] = (Object.keys(schemas) as BrowserToolName[]).map(asTool);
export const BROWSER_TOOL_NAMES = new Set<string>(Object.keys(schemas));

/* -------------------------------------------------------------------------- */
/* In-page snapshot                                                            */
/* -------------------------------------------------------------------------- */

type PageScan = {
  elements: string[];
  names: [number, string][];
  text: string;
  scrollY: number;
  scrollHeight: number;
  viewport: number;
  login: boolean;
  captcha: boolean;
};

/** Runs inside the page: numbers the interactive elements near the viewport and collects the visible text. */
function scanPage({ maxElements, maxText }: { maxElements: number; maxText: number }): PageScan {
  const vh = window.innerHeight;
  const clean = (s: string | null | undefined, n = 80) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const styles = new WeakMap<Element, boolean>();
  const shown = (el: Element) => {
    let ok = styles.get(el);
    if (ok === undefined) {
      const st = getComputedStyle(el);
      ok = st.visibility !== "hidden" && st.display !== "none" && st.opacity !== "0";
      styles.set(el, ok);
    }
    return ok;
  };
  const near = (r: DOMRect, below: number) => r.width >= 2 && r.height >= 2 && r.bottom > 0 && r.top < vh * below;

  document.querySelectorAll("[data-agent-ref]").forEach((e) => e.removeAttribute("data-agent-ref"));
  const selector = [
    "a[href]",
    "button",
    "input:not([type=hidden])",
    "textarea",
    "select",
    "summary",
    "[contenteditable='true']",
    "[contenteditable='']",
    ...["button", "link", "tab", "menuitem", "checkbox", "radio", "option", "combobox", "searchbox", "textbox", "switch"].map((r) => `[role='${r}']`),
  ].join(",");

  const elements: string[] = [];
  const names: [number, string][] = [];
  let n = 0;
  let login = false;
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    if (n >= maxElements) break;
    const r = el.getBoundingClientRect();
    if (!near(r, 1.6) || !shown(el)) continue;
    const input = el as HTMLInputElement;
    if (input.disabled) continue;
    const tag = el.tagName.toLowerCase();
    const type = tag === "input" ? (input.type || "text").toLowerCase() : "";
    if (type === "password") login = true;
    const role =
      el.getAttribute("role") ||
      (tag === "a"
        ? "link"
        : tag === "input"
          ? ["submit", "button", "reset", "image"].includes(type)
            ? "button"
            : ["checkbox", "radio"].includes(type)
              ? type
              : "input"
          : tag === "textarea"
            ? "input"
            : tag === "summary"
              ? "button"
              : tag === "select"
                ? "select"
                : el.isContentEditable
                  ? "input"
                  : tag);
    const name =
      clean(el.getAttribute("aria-label")) ||
      clean(input.labels?.[0]?.innerText) ||
      (role !== "input" && role !== "select" ? clean(el.innerText) : "") ||
      clean(input.placeholder) ||
      clean(el.getAttribute("title")) ||
      clean(el.querySelector("img")?.getAttribute("alt")) ||
      clean(el.getAttribute("name")) ||
      (tag === "input" && ["submit", "button"].includes(type) ? clean(input.value) : "");
    if (!name && role === "link" && !el.querySelector("img,svg")) continue;

    const id = ++n;
    el.setAttribute("data-agent-ref", String(id));
    let line = `[${id}] ${role}${role === "input" && type && type !== "text" ? `(${type})` : ""} "${name}"`;
    if (role === "input" || tag === "textarea") {
      const v = el.isContentEditable ? el.innerText : input.value;
      if (v) line += type === "password" ? " (filled)" : ` value="${clean(v, 60)}"`;
    }
    if (type === "checkbox" || type === "radio") line += input.checked ? " (checked)" : "";
    if (el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-selected") === "true") line += " (selected)";
    if (el.getAttribute("aria-expanded")) line += el.getAttribute("aria-expanded") === "true" ? " (expanded)" : " (collapsed)";
    if (tag === "select") {
      const sel = el as HTMLSelectElement;
      const opts = Array.from(sel.options).slice(0, 12).map((o) => clean(o.text, 30));
      line += ` selected="${clean(sel.selectedOptions[0]?.text, 40)}" options: ${opts.join(" | ")}${sel.options.length > 12 ? " …" : ""}`;
    }
    if (tag === "a") {
      const href = (el as HTMLAnchorElement).href;
      if (href && !href.startsWith("javascript:")) line += ` → ${href.length > 100 ? `${href.slice(0, 100)}…` : href}`;
    }
    if (r.top > vh) line += " (below)";
    elements.push(line);
    names.push([id, name]);
  }

  const parts: string[] = [];
  let length = 0;
  let lastBlock: Element | null = null;
  /** The nearest block-level ancestor, so inline tags (<b>, <a>) don't break lines. */
  const blockOf = (el: Element) => {
    let at: Element | null = el;
    while (at && at.parentElement && getComputedStyle(at).display.startsWith("inline")) at = at.parentElement;
    return at;
  };
  const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() && length < maxText) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    const t = clean(node.textContent, 500);
    if (!t || !parent || parent.closest("script,style,noscript,template,svg")) continue;
    if (!near(parent.getBoundingClientRect(), 1.25) || !shown(parent)) continue;
    const block = blockOf(parent);
    parts.push(block === lastBlock ? ` ${t}` : `\n${t}`);
    length += t.length + 1;
    lastBlock = block;
  }

  const captcha = !!document.querySelector(
    "iframe[src*='recaptcha'],iframe[src*='hcaptcha'],iframe[src*='challenges.cloudflare'],iframe[title*='captcha' i],#challenge-form,.g-recaptcha,.h-captcha,.cf-turnstile",
  );

  return {
    elements,
    names,
    text: parts.join("").trim().slice(0, maxText),
    scrollY: Math.round(window.scrollY),
    scrollHeight: Math.round(document.documentElement.scrollHeight),
    viewport: vh,
    login,
    captcha,
  };
}

/** Runs inside the page: the readable text of the whole page, preferring its main content. */
function pageText() {
  const main = document.querySelector("main, article, [role=main]") as HTMLElement | null;
  const body = document.body?.innerText ?? "";
  const text = main && main.innerText.length > body.length * 0.4 ? main.innerText : body;
  return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/* -------------------------------------------------------------------------- */
/* A run's use of the browser                                                  */
/* -------------------------------------------------------------------------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function normalizeUrl(raw: string): string | null {
  const text = raw.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

type Outcome = { result: object };

/**
 * One agent run's browser. Opens (or reconnects to) the user's cloud browser
 * on first use, streams what it does to the chat, and closes it after the
 * final answer unless the agent handed control to the user.
 */
export class BrowserRun {
  private opening: Promise<LiveSession> | null = null;
  private names = new Map<number, string>();
  private lastPage = "";
  /** The agent asked the user to take control: keep the session open for them. */
  takeover = false;
  used = false;

  constructor(
    private readonly userId: string,
    private readonly resumeId: string | undefined,
    private readonly send: (event: AgentEvent) => void,
  ) {}

  /** The run's session, opened once. */
  private session(): Promise<LiveSession> {
    this.opening ??= (async () => {
      this.send({ t: "browser_action", label: this.resumeId ? "Reconnecting to the browser" : "Starting the cloud browser" });
      const live = (this.resumeId && (await resumeSession(this.resumeId, this.userId))) || (await openSession(this.userId));
      hold(live);
      this.send({ t: "browser", sessionId: live.id, liveUrl: live.liveUrl });
      return live;
    })();
    return this.opening;
  }

  /** Starts the browser while the model is still planning, so the first action doesn't wait for it. */
  warm() {
    this.session().catch(() => {});
  }

  private async page(): Promise<Page> {
    const live = await this.session();
    if (live.page.isClosed()) live.page = live.context.pages().find((p) => !p.isClosed()) ?? (await live.context.newPage());
    return live.page;
  }

  /** Waits for whatever an action set off: a navigation if one starts soon, otherwise a short settle. */
  private async settle(page: Page) {
    const navigated = await page
      .waitForEvent("framenavigated", { timeout: 700, predicate: (f) => f === page.mainFrame() })
      .then(() => true)
      .catch(() => false);
    if (navigated) await page.waitForLoadState("domcontentloaded", { timeout: 12_000 }).catch(() => {});
    await sleep(navigated ? 350 : 150);
  }

  private async snapshot(page: Page) {
    const scan = await page.evaluate(scanPage, { maxElements: SNAPSHOT_ELEMENTS, maxText: SNAPSHOT_TEXT }).catch(async () => {
      // The page navigated mid-scan: give it a moment and try once more.
      await page.waitForLoadState("domcontentloaded", { timeout: 8_000 }).catch(() => {});
      return page.evaluate(scanPage, { maxElements: SNAPSHOT_ELEMENTS, maxText: SNAPSHOT_TEXT });
    });
    this.names = new Map(scan.names);
    const url = page.url();
    const title = await page.title().catch(() => "");
    if (url + title !== this.lastPage) {
      this.lastPage = url + title;
      this.send({ t: "browser_page", url, title });
    }
    const bottom = scan.scrollY + scan.viewport;
    const hints = [
      scan.login && "The page has a password field (a sign-in form). If signing in is needed, call request_user_takeover with kind login.",
      scan.captcha && "The page shows a CAPTCHA or bot check. If it blocks you, call request_user_takeover with kind captcha.",
    ].filter(Boolean);
    return [
      `URL: ${url}`,
      `Title: ${title || "(none)"}`,
      `Scroll: ${scan.scrollY}–${bottom} of ${scan.scrollHeight}px${bottom < scan.scrollHeight - 20 ? " (more below)" : ""}`,
      ...(hints.length ? [`Hints: ${hints.join(" ")}`] : []),
      "",
      "Visible text:",
      scan.text || "(no text)",
      "",
      "Interactive elements:",
      scan.elements.length ? scan.elements.join("\n") : "(none found)",
    ].join("\n");
  }

  private label(n: number) {
    const name = this.names.get(n);
    return name ? `“${name.length > 40 ? `${name.slice(0, 40)}…` : name}”` : `element ${n}`;
  }

  private async element(page: Page, n: number) {
    const loc = page.locator(`[data-agent-ref="${n}"]`).first();
    if (!(await loc.count())) throw new Error(`No element [${n}] on the page any more. Take a browser_snapshot and use its numbers.`);
    return loc;
  }

  /** Runs one browser tool call. Errors are returned to the model, which can try something else. */
  async run(name: string, rawArgs: string): Promise<Outcome> {
    const schema = schemas[name as BrowserToolName];
    let json: unknown;
    try {
      json = JSON.parse(rawArgs || "{}");
    } catch {
      return { result: { error: "Arguments were not valid JSON." } };
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) return { result: { error: `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` } };
    const args = parsed.data as Record<string, unknown>;

    if (typeof args.plan_step === "number") this.send({ t: "plan", steps: [], current: args.plan_step });

    if (name === "browser_plan") {
      const { steps, current } = args as z.infer<(typeof schemas)["browser_plan"]>;
      this.send({ t: "plan", steps, current: current ?? 1 });
      this.warm();
      return { result: { ok: true, note: "Plan shown to the user. Now carry it out." } };
    }

    if (name === "request_user_takeover") {
      const { kind, reason } = args as { kind: TakeoverKind; reason: string };
      // Make sure there is a browser for the user to take over.
      try {
        await this.session();
      } catch (err) {
        return { result: { error: `The browser could not be opened: ${err instanceof Error ? err.message : err}` } };
      }
      this.takeover = true;
      this.send({ t: "browser_takeover", kind, reason });
      return {
        result: {
          ok: true,
          note: "The user has been asked to take control of the live browser. Do not use the browser again in this turn. Reply in one or two sentences: what they need to do there, and to press Continue when finished. Never ask for passwords or codes in chat.",
        },
      };
    }

    this.used = true;
    try {
      const page = await this.page();
      switch (name) {
        case "browser_search": {
          const { query } = args as { query: string };
          this.send({ t: "browser_action", label: `Searching “${query.length > 50 ? `${query.slice(0, 50)}…` : query}”` });
          await page.goto(`https://www.bing.com/search?q=${encodeURIComponent(query)}`, { waitUntil: "domcontentloaded" });
          break;
        }
        case "browser_navigate": {
          const url = normalizeUrl((args as { url: string }).url);
          if (!url) return { result: { error: "Only http and https URLs can be opened." } };
          this.send({ t: "browser_action", label: `Opening ${host(url)}` });
          await page.goto(url, { waitUntil: "domcontentloaded" });
          await page.waitForLoadState("load", { timeout: 2_500 }).catch(() => {});
          break;
        }
        case "browser_snapshot":
          this.send({ t: "browser_action", label: "Looking at the page" });
          break;
        case "browser_click": {
          const { ref: n } = args as { ref: number };
          this.send({ t: "browser_action", label: `Clicking ${this.label(n)}` });
          const loc = await this.element(page, n);
          await loc.click({ timeout: 5_000 }).catch(() => loc.click({ timeout: 3_000, force: true }));
          await this.settle(page);
          break;
        }
        case "browser_type": {
          const { ref: n, text, submit } = args as { ref: number; text: string; submit?: boolean };
          this.send({ t: "browser_action", label: `Typing into ${this.label(n)}` });
          const loc = await this.element(page, n);
          if ((await loc.getAttribute("type"))?.toLowerCase() === "password") {
            return { result: { error: "Never type passwords. Call request_user_takeover so the user signs in themselves." } };
          }
          await loc.fill(text, { timeout: 5_000 }).catch(async () => {
            await loc.click({ timeout: 3_000 });
            await page.keyboard.press("ControlOrMeta+A");
            await page.keyboard.insertText(text);
          });
          if (submit) {
            await loc.press("Enter");
            await this.settle(page);
          }
          break;
        }
        case "browser_select": {
          const { ref: n, option } = args as { ref: number; option: string };
          this.send({ t: "browser_action", label: `Choosing “${option}”` });
          const loc = await this.element(page, n);
          await loc.selectOption({ label: option }, { timeout: 4_000 }).catch(() => loc.selectOption(option, { timeout: 4_000 }));
          await this.settle(page);
          break;
        }
        case "browser_press": {
          const { key } = args as { key: string };
          this.send({ t: "browser_action", label: `Pressing ${key}` });
          await page.keyboard.press(key);
          await this.settle(page);
          break;
        }
        case "browser_scroll": {
          const { direction, screens = 1 } = args as { direction: "down" | "up" | "top" | "bottom"; screens?: number };
          this.send({ t: "browser_action", label: `Scrolling ${direction === "top" || direction === "bottom" ? `to the ${direction}` : direction}` });
          await page.evaluate(
            ({ direction, screens }) => {
              const top = direction === "top" ? 0 : direction === "bottom" ? document.documentElement.scrollHeight : undefined;
              if (top !== undefined) window.scrollTo({ top, behavior: "instant" });
              else window.scrollBy({ top: (direction === "down" ? 1 : -1) * window.innerHeight * 0.85 * screens, behavior: "instant" });
            },
            { direction, screens },
          );
          await sleep(250);
          break;
        }
        case "browser_back":
          this.send({ t: "browser_action", label: "Going back" });
          await page.goBack({ waitUntil: "domcontentloaded", timeout: 12_000 });
          break;
        case "browser_wait": {
          const { seconds } = args as { seconds: number };
          this.send({ t: "browser_action", label: "Waiting for the page" });
          await Promise.race([page.waitForLoadState("networkidle", { timeout: seconds * 1000 }).catch(() => {}), sleep(seconds * 1000)]);
          break;
        }
        case "browser_read": {
          const { part = 1 } = args as { part?: number };
          this.send({ t: "browser_action", label: part > 1 ? `Reading the page (part ${part})` : "Reading the page" });
          const text = await page.evaluate(pageText);
          const parts = Math.max(1, Math.ceil(text.length / READ_CHUNK));
          const url = page.url();
          const title = await page.title().catch(() => "");
          if (url + title !== this.lastPage) {
            this.lastPage = url + title;
            this.send({ t: "browser_page", url, title });
          }
          return {
            result: {
              url,
              title,
              part: Math.min(part, parts),
              parts,
              text: part > parts ? "(no more text)" : text.slice((part - 1) * READ_CHUNK, part * READ_CHUNK),
            },
          };
        }
        default:
          return { result: { error: `Unknown browser tool ${name}.` } };
      }
      return { result: { page: await this.snapshot(page) } };
    } catch (err) {
      const message = err instanceof Error ? err.message.split("\n")[0] : String(err);
      if (!this.opening || (await this.opening.then(() => false).catch(() => true))) {
        return { result: { error: `The cloud browser could not be started: ${message}. Answer without the browser.` } };
      }
      return { result: { error: message } };
    }
  }

  /**
   * Called when the run ends. A finished answer closes the browser (saving any
   * sign-ins to the user's context). A hand-off or a stopped run keeps it open
   * for the user; the idle timer closes it if nobody comes back.
   */
  async finish(outcome: "answered" | "aborted") {
    const live = this.opening ? await this.opening.catch(() => null) : null;
    if (live) release(live);
    if (this.takeover || outcome === "aborted") return;
    const id = live?.id ?? this.resumeId;
    if (!id) return;
    await closeSession(id, this.userId);
    this.send({ t: "browser_closed" });
  }
}
