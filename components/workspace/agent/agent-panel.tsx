"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AiMagicIcon,
  ArrowDown01Icon,
  ArrowUp02Icon,
  Attachment01Icon,
  BubbleChatIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Doc01Icon,
  NoteAddIcon,
  PencilEdit02Icon,
  QuoteDownIcon,
  Refresh01Icon,
  StickyNote02Icon,
  StopIcon,
  TextSelectionIcon,
  Tick02Icon,
  Undo02Icon,
} from "@hugeicons/core-free-icons";

import { AiLimitNotice } from "@/components/billing/ai-limit-notice";
import { useBilling } from "@/components/billing/billing-provider";
import { BrandIcon } from "@/components/ui/brand-icon";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { AgentMarkdown } from "@/components/workspace/agent/agent-markdown";
import { BrowserCard, PlanChecklist, type BrowserControls } from "@/components/workspace/agent/browser-card";
import type { PendingRun } from "@/components/workspace/agent/apply-ops";
import { suggestionsFor, type Suggestion } from "@/components/workspace/agent/page-context";
import type { AgentChat, ChatMessage, ChatSelection } from "@/components/workspace/agent/use-agent-chat";
import { ToolButton } from "@/components/workspace/tool-button";
import { AGENT_MODELS, DOCUMENT_ACCEPT, type AgentMode } from "@/lib/agent/protocol";
import { aiExhausted } from "@/lib/billing/plans";
import type { PageElement } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

type InsertKind = "markdown" | "sticky";

type Props = {
  chat: AgentChat;
  /** Elements on the active page, for the suggestion chips. Notebook only. */
  pageElements?: PageElement[];
  pageNumber?: number;
  pending?: PendingRun | null;
  onKeep?: () => void;
  onDiscard?: () => void;
  /** Adds text from a reply to the page; returns how many elements were added. Notebook only. */
  onInsert?: (text: string, kind: InsertKind) => number;
  onClose: () => void;
  /** Line under the title; defaults to the page being read. */
  subtitle?: string;
  /** Empty-state copy and starting points; defaults to suggestions for the page. */
  empty?: { title: string; description: string; suggestions: Suggestion[] };
  /** The chat / write-to-notebook switch (notebook only). */
  showModes?: boolean;
  /** Attaching documents (notebook only). */
  allowAttachments?: boolean;
  placeholder?: string;
  /** Generative UI blocks inside an assistant message. */
  renderUI?: (message: ChatMessage) => ReactNode;
};

const noop = () => {};

const EMPTY_ELEMENTS: PageElement[] = [];

const MODES: { id: AgentMode; label: string; icon: IconSvgElement; hint: string }[] = [
  { id: "chat", label: "Reply in chat", icon: BubbleChatIcon, hint: "Answers here; add them to the page when you like." },
  { id: "write", label: "Write to notebook", icon: PencilEdit02Icon, hint: "The agent edits the page directly. Review, then keep or discard." },
];

export function AgentPanel({
  chat,
  pageElements = EMPTY_ELEMENTS,
  pageNumber = 1,
  pending = null,
  onKeep = noop,
  onDiscard = noop,
  onInsert,
  onClose,
  subtitle,
  empty,
  showModes = true,
  allowAttachments = true,
  placeholder,
  renderUI,
}: Props) {
  const [draft, setDraft] = useState("");
  // Out of AI uses on the user's plan: the composer is paused until they upgrade.
  const billing = useBilling();
  const aiLocked = aiExhausted(billing.entitlements);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [showJump, setShowJump] = useState(false);

  const suggestions = useMemo(
    () => empty?.suggestions ?? suggestionsFor(pageElements, chat.documents.length > 0),
    [empty, pageElements, chat.documents.length],
  );
  const model = AGENT_MODELS.find((m) => m.id === chat.model) ?? AGENT_MODELS[0];
  const browserControls = useMemo<BrowserControls>(
    () => ({
      activeId: chat.browserId,
      controlling: chat.controlling,
      onTakeControl: chat.takeControl,
      onRelease: chat.releaseControl,
      onContinue: chat.continueTask,
    }),
    [chat.browserId, chat.controlling, chat.takeControl, chat.releaseControl, chat.continueTask],
  );

  // Follow the stream while the user is at the bottom.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat.messages]);

  // On opening, and whenever something is attached from the page, the next step is typing.
  const selectionId = chat.selection?.id;
  useEffect(() => {
    inputRef.current?.focus();
  }, [selectionId]);

  const submit = (text = draft, mode?: AgentMode) => {
    if (!text.trim() || chat.busy || chat.selection?.loading) return;
    if (aiLocked) return billing.openUpgrade("ai");
    stick.current = true;
    void chat.send(text, mode);
    if (text === draft) setDraft("");
  };

  const pick = (s: Suggestion) => submit(s.prompt, s.mode);

  const askFollowUp = (quote: string) => {
    const quoted = quote
      .trim()
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
    setDraft((d) => `${quoted}\n\n${d}`);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const insert = (text: string, kind: InsertKind) => {
    if (!onInsert) return;
    const n = onInsert(text, kind);
    if (!n) toast.add({ title: "Nothing to add", description: "That reply has no content to place on the page." });
  };

  const attachFiles = async (files: File[]) => {
    for (const file of files) {
      const error = await chat.attach(file);
      if (error) toast.add({ title: `Couldn't attach “${file.name}”`, description: error, type: "error" });
    }
  };

  return (
    <aside aria-label="AI agent" className="flex h-full min-w-0 flex-col border-l bg-background">
      {/* Header */}
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <BrandIcon className="size-7 rounded-lg shadow-sm shadow-brand/30">
          <HugeiconsIcon icon={AiMagicIcon} size={15} strokeWidth={2} />
        </BrandIcon>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-tight font-semibold">AI Agent</p>
          <p className="truncate text-[11px] leading-tight text-muted-foreground">{subtitle ?? `Reading page ${pageNumber}`}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Model"
            className="flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted"
          >
            {model.label}
            <HugeiconsIcon icon={ArrowDown01Icon} size={12} strokeWidth={2} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={6} className="w-48">
            {AGENT_MODELS.map((m) => (
              <DropdownMenuItem key={m.id} onClick={() => chat.setModel(m.id)}>
                <span className="flex-1">{m.label}</span>
                <span className="text-xs text-muted-foreground">{m.hint}</span>
                {m.id === chat.model && <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2} />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <ToolButton icon={Refresh01Icon} label="New chat" onClick={chat.clear} disabled={!chat.messages.length} />
        <ToolButton icon={Cancel01Icon} label="Close agent" onClick={onClose} />
      </div>

      {/* Conversation */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            stick.current = atBottom;
            setShowJump(!atBottom);
          }}
          className="absolute inset-0 overflow-y-auto overscroll-contain px-4 py-4"
        >
          {chat.messages.length === 0 ? (
            <EmptyState
              title={empty?.title ?? `What should we do with page ${pageNumber}?`}
              description={
                empty?.description ??
                (pageElements.length
                  ? `I can see the ${pageElements.length} item${pageElements.length === 1 ? "" : "s"} on this page. Ask anything, or attach a PDF to work from.`
                  : "This page is empty. Ask me to write something, or attach a PDF to work from.")
              }
              suggestions={suggestions}
              onPick={pick}
              disabled={chat.busy}
            />
          ) : (
            <div className="flex flex-col gap-5">
              {chat.messages.map((m) => (
                <MessageView
                  key={m.id}
                  message={m}
                  pending={pending}
                  onInsert={onInsert ? insert : undefined}
                  renderUI={renderUI}
                  onKeep={onKeep}
                  onDiscard={onDiscard}
                  browserControls={browserControls}
                />
              ))}
            </div>
          )}
        </div>
        <SelectionPopover
          containerRef={scrollRef}
          onAdd={onInsert ? (t) => insert(t, "markdown") : undefined}
          onSticky={onInsert ? (t) => insert(t, "sticky") : undefined}
          onAsk={askFollowUp}
        />
        {showJump && (
          <button
            type="button"
            aria-label="Scroll to latest"
            onClick={() => {
              const el = scrollRef.current;
              if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
            }}
            className="absolute bottom-3 left-1/2 flex size-8 -translate-x-1/2 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-md transition-colors hover:text-foreground"
          >
            <HugeiconsIcon icon={ArrowDown01Icon} size={16} strokeWidth={2} />
          </button>
        )}
      </div>

      {/* Pending changes */}
      {pending && (
        <div className="mx-3 mb-2 flex items-center gap-2 rounded-xl border border-brand-accent/30 bg-brand-accent/[0.06] px-3 py-2 text-xs">
          <span className="size-2 shrink-0 animate-pulse rounded-full bg-brand" />
          <span className="min-w-0 flex-1 font-medium">
            {pending.count} change{pending.count === 1 ? "" : "s"} on the page — review the outline
          </span>
          <Button size="xs" variant="ghost" onClick={onDiscard}>
            Discard
          </Button>
          <Button size="xs" onClick={onKeep}>
            Keep
          </Button>
        </div>
      )}

      {/* Composer */}
      <div className="shrink-0 border-t p-3">
        {aiLocked && <AiLimitNotice className="mb-2" />}
        {(chat.documents.length > 0 || chat.uploading || chat.selection) && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {chat.selection && <SelectionChip selection={chat.selection} onRemove={chat.removeSelection} />}
            {chat.documents.map((d) => (
              <span key={d.id} className="flex h-7 max-w-full items-center gap-1.5 rounded-lg bg-muted pr-1 pl-2 text-xs">
                <HugeiconsIcon icon={Doc01Icon} size={14} strokeWidth={1.75} className="shrink-0 text-brand-accent" />
                <span className="truncate font-medium" title={d.name}>
                  {d.name}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {d.pages > 1 ? `${d.pages} pages` : "1 page"}
                  {d.truncated ? " · trimmed" : ""}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${d.name}`}
                  onClick={() => chat.removeDocument(d.id)}
                  className="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground"
                >
                  <HugeiconsIcon icon={Cancel01Icon} size={12} strokeWidth={2} />
                </button>
              </span>
            ))}
            {chat.uploading && (
              <span className="flex h-7 items-center gap-1.5 rounded-lg bg-muted px-2 text-xs text-muted-foreground">
                <Spinner className="size-3.5" /> Reading {chat.uploading}…
              </span>
            )}
          </div>
        )}

        <div
          className="rounded-xl border bg-background transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30 dark:bg-input/30"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
          onDrop={(e) => {
            const files = [...e.dataTransfer.files];
            if (!files.length) return;
            e.preventDefault();
            void attachFiles(files);
          }}
        >
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            disabled={aiLocked}
            placeholder={
              placeholder ?? (chat.selection ? "Ask about the selection…" : chat.mode === "write" ? "Tell the agent what to write on the page…" : "Ask about this page or your documents…")
            }
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            className="field-sizing-content max-h-48 min-h-11 w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60"
          />
          <div className="flex items-center gap-1 px-1.5 pb-1.5">
            {allowAttachments && (
              <ToolButton icon={Attachment01Icon} label="Attach PDF, Word or text (max 5 MB)" side="top" onClick={() => fileRef.current?.click()} />
            )}
            {showModes && <ModeToggle mode={chat.mode} onChange={chat.setMode} />}
            <span className="flex-1" />
            {chat.busy ? (
              <Button size="icon-sm" variant="secondary" aria-label="Stop" onClick={chat.stop}>
                <HugeiconsIcon icon={StopIcon} size={14} strokeWidth={2} />
              </Button>
            ) : (
              <Button size="icon-sm" aria-label="Send" disabled={!draft.trim() || aiLocked || !!chat.selection?.loading} onClick={() => submit()}>
                <HugeiconsIcon icon={ArrowUp02Icon} size={16} strokeWidth={2} />
              </Button>
            )}
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={DOCUMENT_ACCEPT}
          multiple
          className="hidden"
          tabIndex={-1}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void attachFiles(files);
          }}
        />
      </div>
    </aside>
  );
}

/* -------------------------------------------------------------------------- */

function ModeToggle({ mode, onChange }: { mode: AgentMode; onChange: (m: AgentMode) => void }) {
  return (
    <div role="radiogroup" aria-label="Agent mode" className="flex items-center gap-0.5 rounded-lg bg-muted/70 p-0.5">
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={mode === m.id}
          title={m.hint}
          onClick={() => onChange(m.id)}
          className={cn(
            "flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            mode === m.id ? "bg-background text-foreground shadow-sm" : "hover:text-foreground",
            mode === m.id && m.id === "write" && "text-brand-accent",
          )}
        >
          <HugeiconsIcon icon={m.icon} size={13} strokeWidth={2} />
          <span className="hidden min-[380px]:inline">{m.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Page content picked with the AI cursor, on the composer or a sent message. */
function SelectionChip({ selection, onRemove }: { selection: ChatSelection; onRemove?: () => void }) {
  return (
    <span className="flex h-7 max-w-full items-center gap-1.5 rounded-lg bg-brand-accent/10 px-2 text-xs text-brand-accent">
      {selection.loading ? (
        <Spinner className="size-3.5" />
      ) : (
        <HugeiconsIcon icon={TextSelectionIcon} size={14} strokeWidth={1.75} className="shrink-0" />
      )}
      <span className="truncate font-medium" title={selection.label}>
        {selection.loading ? "Reading selection…" : selection.label}
      </span>
      {onRemove && (
        <button
          type="button"
          aria-label="Remove selection"
          onClick={onRemove}
          className="-mr-1 flex size-5 shrink-0 items-center justify-center rounded-md hover:bg-background"
        >
          <HugeiconsIcon icon={Cancel01Icon} size={12} strokeWidth={2} />
        </button>
      )}
    </span>
  );
}

function EmptyState({
  title,
  description,
  suggestions,
  onPick,
  disabled,
}: {
  title: string;
  description: string;
  suggestions: Suggestion[];
  onPick: (s: Suggestion) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex min-h-full flex-col justify-end gap-4 pb-1">
      <div>
        <p className="text-base font-semibold tracking-tight">{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <button
            key={s.label}
            type="button"
            disabled={disabled}
            onClick={() => onPick(s)}
            title={s.prompt}
            className="flex h-8 items-center gap-1.5 rounded-full border bg-background px-3 text-xs font-medium transition-colors outline-none hover:border-brand-accent/60 hover:bg-brand-accent/5 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
          >
            <HugeiconsIcon
              icon={s.mode === "write" ? PencilEdit02Icon : AiMagicIcon}
              size={13}
              strokeWidth={2}
              className="text-brand-accent"
            />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const MessageView = memo(function MessageView({
  message: m,
  pending,
  onInsert,
  onKeep,
  onDiscard,
  browserControls,
  renderUI,
}: {
  message: ChatMessage;
  pending: PendingRun | null;
  onInsert?: (text: string, kind: InsertKind) => void;
  onKeep: () => void;
  onDiscard: () => void;
  browserControls: BrowserControls;
  renderUI?: (message: ChatMessage) => ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  if (m.role === "user") {
    return (
      <div className="flex flex-col items-end gap-1.5">
        {m.selection && <SelectionChip selection={m.selection} />}
        {m.selection?.images[0] && (
          // eslint-disable-next-line @next/next/no-img-element -- a local data URL
          <img src={m.selection.images[0]} alt="Selected content" className="max-h-36 max-w-[70%] rounded-lg border object-contain" />
        )}
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-muted px-3.5 py-2 text-sm whitespace-pre-wrap">{m.content}</div>
      </div>
    );
  }

  const streaming = m.status === "streaming";
  const isPending = !!m.applied && pending?.tag === m.applied.tag;

  return (
    <div className="flex flex-col gap-2">
      {m.steps.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
          {m.steps.map((s, i) => (
            <li key={i} className="flex items-center gap-1.5">
              {streaming && i === m.steps.length - 1 ? (
                <Spinner className="size-3" />
              ) : (
                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={13} strokeWidth={2} className="text-emerald-600 dark:text-emerald-400" />
              )}
              {s}
            </li>
          ))}
        </ul>
      )}

      {m.plan && m.plan.steps.length > 0 && (
        <PlanChecklist plan={m.plan} running={streaming} finished={!streaming && m.status === "done" && !m.browser?.takeover} />
      )}

      {m.browser && <BrowserCard view={m.browser} streaming={streaming} controls={browserControls} />}

      {m.content ? (
        <div data-agent-reply={m.id} className="selection:bg-brand-accent/25">
          <AgentMarkdown text={m.content} />
        </div>
      ) : (
        streaming &&
        !m.steps.length &&
        !m.browser &&
        !m.plan &&
        !m.ui?.length && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner className="size-3.5" /> Thinking…
          </div>
        )
      )}

      {m.ui && m.ui.length > 0 && renderUI?.(m)}

      {m.status === "error" && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive dark:bg-destructive/20">{m.error}</p>
      )}

      {m.applied && (
        <div className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
          <HugeiconsIcon icon={PencilEdit02Icon} size={13} strokeWidth={2} className="text-brand-accent" />
          <span className="flex-1">
            {m.applied.count} change{m.applied.count === 1 ? "" : "s"} written to the notebook
            {m.applied.outcome === "kept" && " · kept"}
            {m.applied.outcome === "discarded" && " · discarded"}
          </span>
          {isPending && (
            <>
              <Button size="xs" variant="ghost" onClick={onDiscard}>
                <HugeiconsIcon icon={Undo02Icon} data-icon="inline-start" strokeWidth={2} />
                Discard
              </Button>
              <Button size="xs" onClick={onKeep}>
                Keep
              </Button>
            </>
          )}
        </div>
      )}

      {m.status === "done" && m.content && !m.applied && (
        <div className="flex items-center gap-1">
          {onInsert && (
            <Button size="xs" variant="outline" onClick={() => onInsert(m.content, "markdown")}>
              <HugeiconsIcon icon={NoteAddIcon} data-icon="inline-start" strokeWidth={2} />
              Add to notebook
            </Button>
          )}
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Copy reply"
            onClick={() =>
              void navigator.clipboard?.writeText(m.content).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
            }
          >
            <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} strokeWidth={2} />
          </Button>
        </div>
      )}
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Selection popover                                                          */
/* -------------------------------------------------------------------------- */

/** A small toolbar over text selected inside an agent reply. */
function SelectionPopover({
  containerRef,
  onAdd,
  onSticky,
  onAsk,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  onAdd?: (text: string) => void;
  onSticky?: (text: string) => void;
  onAsk: (text: string) => void;
}) {
  const [sel, setSel] = useState<{ text: string; x: number; y: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const read = () => {
      const s = window.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return setSel(null);
      const range = s.getRangeAt(0);
      const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
      const end = range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement;
      const reply = start?.closest("[data-agent-reply]");
      if (!reply || !container.contains(reply) || !end || !reply.contains(end)) return setSel(null);
      const text = s.toString().trim();
      if (!text) return setSel(null);
      const r = range.getBoundingClientRect();
      const host = container.parentElement!.getBoundingClientRect();
      setSel({ text, x: r.left + r.width / 2 - host.left, y: r.top - host.top });
    };

    const onUp = () => requestAnimationFrame(read);
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setSel(null);
    };
    const onScroll = () => setSel(null);
    container.addEventListener("pointerup", onUp);
    container.addEventListener("keyup", onUp);
    container.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      container.removeEventListener("pointerup", onUp);
      container.removeEventListener("keyup", onUp);
      container.removeEventListener("scroll", onScroll);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [containerRef]);

  if (!sel) return null;

  const run = (fn: (t: string) => void) => () => {
    fn(sel.text);
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };

  const items: { label: string; icon: IconSvgElement; onClick: () => void }[] = [
    ...(onAdd ? [{ label: "Add selection", icon: TextSelectionIcon, onClick: run(onAdd) }] : []),
    ...(onSticky ? [{ label: "Add as sticky", icon: StickyNote02Icon, onClick: run(onSticky) }] : []),
    { label: "Ask follow-up", icon: QuoteDownIcon, onClick: run(onAsk) },
  ];

  return (
    <div
      ref={boxRef}
      role="toolbar"
      aria-label="Selected text"
      // Keep the text selected while clicking.
      onPointerDown={(e) => e.preventDefault()}
      className="absolute z-20 flex -translate-x-1/2 -translate-y-full items-center gap-0.5 rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg"
      style={{ left: Math.max(150, sel.x), top: Math.max(44, sel.y - 8) }}
    >
      {items.map((it) => (
        <button
          key={it.label}
          type="button"
          onClick={it.onClick}
          className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <HugeiconsIcon icon={it.icon} size={14} strokeWidth={1.75} />
          {it.label}
        </button>
      ))}
    </div>
  );
}
