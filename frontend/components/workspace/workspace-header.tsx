"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Alert02Icon,
  AiMagicIcon,
  ArrowLeft01Icon,
  Attachment01Icon,
  CloudSavingDone01Icon,
  Cursor01Icon,
  Download04Icon,
  FileAddIcon,
  HandIcon,
  ImageAdd01Icon,
  KeyboardIcon,
  Mic01Icon,
  MinusSignIcon,
  MoreHorizontalIcon,
  PlusSignIcon,
  Settings02Icon,
  SidebarLeftIcon,
  StickyNote02Icon,
  TextFontIcon,
  UserAdd01Icon,
  ViewIcon,
} from "@hugeicons/core-free-icons";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { InsertMenu, type InsertKind } from "@/components/workspace/insert-menu";
import { ToolButton } from "@/components/workspace/tool-button";
import type { SaveStatus } from "@/components/workspace/use-autosave";
import type { VoiceStatus } from "@/components/workspace/voice/use-voice-notes";
import { ZOOM_STEPS, type WorkspaceTool } from "@/components/workspace/types";
import { renameNotebook } from "@/lib/notebooks/actions";
import type { NotebookRole } from "@/lib/notebooks/sharing";
import { cn } from "@/lib/utils";

const TOOLS: { id: WorkspaceTool; label: string; icon: IconSvgElement; shortcut: string }[] = [
  { id: "select", label: "Select", icon: Cursor01Icon, shortcut: "V" },
  { id: "hand", label: "Hand · or hold Space", icon: HandIcon, shortcut: "Space" },
  { id: "ai", label: "AI cursor", icon: AiMagicIcon, shortcut: "A" },
  { id: "text", label: "Text", icon: TextFontIcon, shortcut: "T" },
  { id: "sticky", label: "Sticky note", icon: StickyNote02Icon, shortcut: "N" },
];

type HeaderProps = {
  notebookId: string;
  title: string;
  emoji: string;
  /** The viewer's access; "view" hides every editing control. */
  role: NotebookRole;
  onShare: () => void;
  onExport: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  tool: WorkspaceTool;
  onToolChange: (tool: WorkspaceTool) => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomTo: (zoom: number) => void;
  onFitWidth: () => void;
  onAddPage: () => void;
  saveStatus: SaveStatus;
  onRetrySave: () => void;
  onUpload: (files: File[]) => void;
  onInsert: (kind: InsertKind) => void;
  onInsertLink: (url: string) => void;
  agentOpen: boolean;
  onToggleAgent: () => void;
  /** Voice notes: dictation that writes onto the current page. */
  voiceStatus: VoiceStatus;
  onToggleVoice: () => void;
};

export function WorkspaceHeader(props: HeaderProps) {
  const { sidebarOpen, onToggleSidebar, onAddPage, role } = props;
  const readOnly = role === "view";

  return (
    <header className="relative z-30 shrink-0 border-b bg-background/85 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-2 px-2 sm:px-3 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        {/* Left */}
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href="/dashboard"
                  aria-label="Back to shelf"
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              }
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={1.75} />
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={8}>
              Back to shelf
            </TooltipContent>
          </Tooltip>
          <ToolButton
            icon={SidebarLeftIcon}
            label={sidebarOpen ? "Hide pages" : "Show pages"}
            shortcut="⌘ \"
            onClick={onToggleSidebar}
            className={cn(sidebarOpen && "text-foreground")}
          />
          <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
          <NotebookTitle id={props.notebookId} title={props.title} emoji={props.emoji} canRename={role === "owner"} />
          {readOnly ? <ViewOnlyBadge /> : <SaveIndicator status={props.saveStatus} onRetry={props.onRetrySave} />}
        </div>

        {/* Center: tools. On small screens this row moves below the header bar. */}
        {readOnly ? <div className="hidden lg:block" /> : <ToolsBar {...props} className="hidden lg:flex" />}

        {/* Right */}
        <div className="flex shrink-0 items-center justify-end gap-1">
          <ZoomControls {...props} className="hidden sm:flex" />
          {!readOnly && <ToolButton icon={FileAddIcon} label="Add page" onClick={onAddPage} className="hidden sm:flex" />}
          <ToolButton icon={Download04Icon} label="Export" onClick={props.onExport} className="hidden sm:flex" />
          {!readOnly && <AgentButton open={props.agentOpen} onToggle={props.onToggleAgent} />}
          <Button size="lg" className="ml-1 rounded-lg px-3" onClick={props.onShare}>
            <HugeiconsIcon icon={UserAdd01Icon} size={16} strokeWidth={2} data-icon="inline-start" />
            <span className="hidden sm:inline">Share</span>
            <span className="sr-only sm:hidden">Share</span>
          </Button>
          <MoreMenu {...props} />
        </div>
      </div>

      {!readOnly && (
        <div className="flex justify-center border-t px-2 py-1.5 lg:hidden">
          <ToolsBar {...props} className="flex" />
        </div>
      )}
    </header>
  );
}

/** Shown in place of the save status when the viewer can't edit. */
function ViewOnlyBadge() {
  return (
    <span
      className="ml-1 flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs font-medium text-muted-foreground"
      title="You can view this notebook but not edit it"
    >
      <HugeiconsIcon icon={ViewIcon} size={14} strokeWidth={1.75} />
      <span className="hidden sm:inline">View only</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* AI Agent                                                                   */
/* -------------------------------------------------------------------------- */

function AgentButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-pressed={open}
            aria-label="AI Agent"
            onClick={onToggle}
            className={cn(
              "flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              open
                ? "bg-brand text-brand-foreground shadow-sm shadow-brand/30"
                : "text-brand-accent ring-1 ring-brand-accent/25 hover:bg-brand-accent/[0.07]",
            )}
          />
        }
      >
        <HugeiconsIcon icon={AiMagicIcon} size={16} strokeWidth={2} />
        <span className="hidden md:inline">AI Agent</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={8}>
        {open ? "Close AI agent" : "Open AI agent"}
        <Kbd>⌘ J</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}

/* -------------------------------------------------------------------------- */
/* Title                                                                      */
/* -------------------------------------------------------------------------- */

/** The notebook name; click to rename in place. */
function NotebookTitle({ id, title: initial, emoji, canRename }: { id: string; title: string; emoji: string; canRename: boolean }) {
  const [title, setTitle] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  async function commit() {
    setEditing(false);
    const next = draft.trim();
    if (!next || next === title) {
      setDraft(title);
      return;
    }
    const previous = title;
    setTitle(next); // optimistic
    const result = await renameNotebook(id, next);
    if (!result.ok) {
      setTitle(previous);
      setDraft(previous);
      toast.add({ title: "Couldn't rename notebook", description: result.error, type: "error" });
    } else {
      setTitle(result.title);
      setDraft(result.title);
      document.title = `${result.title} · Kai NoteBook`;
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-sm">
        {emoji}
      </span>
      {!canRename ? (
        <span className="min-w-0 truncate px-1.5 text-sm font-semibold">{title}</span>
      ) : editing ? (
        <input
          ref={inputRef}
          value={draft}
          maxLength={80}
          aria-label="Notebook name"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setDraft(title);
              setEditing(false);
            }
          }}
          className="h-8 w-full min-w-0 max-w-64 rounded-lg border bg-background px-2 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          title="Rename notebook"
          className="h-8 min-w-0 truncate rounded-lg px-1.5 text-left text-sm font-semibold transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {title}
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tools                                                                      */
/* -------------------------------------------------------------------------- */

function ToolsBar({ tool, onToolChange, onUpload, onInsert, onInsertLink, voiceStatus, onToggleVoice, className }: HeaderProps & { className?: string }) {
  const imageRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length) onUpload(files);
  };

  return (
    <div
      role="toolbar"
      aria-label="Notebook tools"
      className={cn("items-center gap-0.5 rounded-xl bg-muted/60 p-1 ring-1 ring-border/60", className)}
    >
      {TOOLS.map((t) => (
        <ToolButton
          key={t.id}
          icon={t.icon}
          label={t.label}
          shortcut={t.shortcut}
          active={tool === t.id}
          onClick={() => onToolChange(t.id)}
          className={cn(
            !(tool === t.id) && "hover:bg-background",
            t.id === "ai" &&
              tool === "ai" &&
              "bg-brand text-brand-foreground shadow-sm shadow-brand/30 hover:bg-transparent hover:text-brand-foreground",
            t.id === "ai" && tool !== "ai" && "text-brand-accent",
          )}
        />
      ))}
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <ToolButton icon={ImageAdd01Icon} label="Upload image" className="hover:bg-background" onClick={() => imageRef.current?.click()} />
      <ToolButton icon={Attachment01Icon} label="Upload file" className="hover:bg-background" onClick={() => fileRef.current?.click()} />
      <InsertMenu onInsert={onInsert} onInsertLink={onInsertLink} />
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <VoiceButton status={voiceStatus} onToggle={onToggleVoice} />
      <input
        ref={imageRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
        multiple
        className="hidden"
        tabIndex={-1}
        onChange={onPicked}
      />
      <input ref={fileRef} type="file" multiple className="hidden" tabIndex={-1} onChange={onPicked} />
    </div>
  );
}

/** Starts dictation, or stops it while recording. */
function VoiceButton({ status, onToggle }: { status: VoiceStatus; onToggle: () => void }) {
  const on = status !== "idle";
  const label = on ? (status === "finishing" ? "Finishing voice notes" : "Stop voice notes") : "Voice notes · dictate onto the page";
  return (
    <ToolButton
      icon={Mic01Icon}
      label={label}
      shortcut="⇧ ⌘ M"
      active={on}
      disabled={status === "finishing"}
      onClick={onToggle}
      className={cn(
        on
          ? "bg-red-500 text-white shadow-sm shadow-red-500/30 hover:bg-red-600 hover:text-white"
          : "hover:bg-background",
      )}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Save status                                                                */
/* -------------------------------------------------------------------------- */

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  if (status === "error") {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="ml-1 flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 text-xs font-medium text-destructive transition-colors outline-none hover:bg-destructive/15 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <HugeiconsIcon icon={Alert02Icon} size={14} strokeWidth={2} />
        <span className="hidden sm:inline">Couldn&apos;t save ·</span> Retry
      </button>
    );
  }
  const busy = status !== "saved";
  return (
    <span
      role="status"
      aria-live="polite"
      className="ml-1 flex h-7 shrink-0 items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground"
      title={busy ? "Saving your changes" : "All changes saved"}
    >
      {busy ? <Spinner className="size-3.5" /> : <HugeiconsIcon icon={CloudSavingDone01Icon} size={15} strokeWidth={1.75} />}
      <span className="hidden md:inline">{busy ? "Saving…" : "Saved"}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Zoom                                                                       */
/* -------------------------------------------------------------------------- */

function ZoomControls({ zoom, onZoomIn, onZoomOut, onZoomTo, onFitWidth, className }: HeaderProps & { className?: string }) {
  return (
    <div className={cn("items-center rounded-lg ring-1 ring-border", className)}>
      <ToolButton icon={MinusSignIcon} label="Zoom out" shortcut="⌘ −" onClick={onZoomOut} disabled={zoom <= ZOOM_STEPS[0]} />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Zoom level"
          className="h-8 w-14 rounded-md text-xs font-medium text-muted-foreground tabular-nums transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted"
        >
          {Math.round(zoom * 100)}%
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" sideOffset={8} className="w-40">
          <DropdownMenuItem onClick={onFitWidth}>Fit to width</DropdownMenuItem>
          <DropdownMenuItem onClick={() => onZoomTo(1)}>
            Actual size
            <DropdownMenuShortcut>⌘0</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {ZOOM_STEPS.map((z) => (
            <DropdownMenuItem key={z} onClick={() => onZoomTo(z)} className={cn(Math.abs(zoom - z) < 0.001 && "font-semibold")}>
              {Math.round(z * 100)}%
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ToolButton
        icon={PlusSignIcon}
        label="Zoom in"
        shortcut="⌘ +"
        onClick={onZoomIn}
        disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* More                                                                       */
/* -------------------------------------------------------------------------- */

function MoreMenu({ sidebarOpen, onToggleSidebar, onAddPage, onFitWidth, onExport, role }: HeaderProps) {
  const soon = (title: string) => () => toast.add({ title: `${title} is coming soon` });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="More options"
        className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted data-popup-open:text-foreground"
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} size={18} strokeWidth={1.75} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-52">
        {role !== "view" && (
          <DropdownMenuItem onClick={onAddPage} className="sm:hidden">
            <HugeiconsIcon icon={FileAddIcon} strokeWidth={1.75} />
            Add page
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onFitWidth} className="sm:hidden">
          Fit to width
        </DropdownMenuItem>
        <DropdownMenuCheckboxItem checked={sidebarOpen} onCheckedChange={onToggleSidebar}>
          Page sidebar
          <DropdownMenuShortcut>⌘\</DropdownMenuShortcut>
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onExport}>
          <HugeiconsIcon icon={Download04Icon} strokeWidth={1.75} />
          Export…
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setShortcutsOpen(true)}>
          <HugeiconsIcon icon={KeyboardIcon} strokeWidth={1.75} />
          Keyboard shortcuts
        </DropdownMenuItem>
        {role === "owner" && (
          <DropdownMenuItem onClick={soon("Notebook settings")}>
            <HugeiconsIcon icon={Settings02Icon} strokeWidth={1.75} />
            Notebook settings
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
    <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  );
}

const SHORTCUTS: { title: string; items: [string, string[]][] }[] = [
  {
    title: "Tools",
    items: [
      ["Select", ["V"]],
      ["Pan while held", ["Space"]],
      ["Pen", ["P"]],
      ["Pencil", ["B"]],
      ["Chalk", ["C"]],
      ["Highlighter", ["H"]],
      ["Eraser", ["E"]],
      ["Lasso select", ["L"]],
      ["Text", ["T"]],
      ["Sticky note", ["N"]],
      ["Shapes (press again to cycle)", ["S"]],
    ],
  },
  {
    title: "Editing",
    items: [
      ["Undo", ["⌘", "Z"]],
      ["Redo", ["⇧", "⌘", "Z"]],
      ["Copy / cut / paste", ["⌘", "C / X / V"]],
      ["Duplicate", ["⌘", "D"]],
      ["Select all on page", ["⌘", "A"]],
      ["Edit selected", ["Enter"]],
      ["Delete", ["⌫"]],
      ["Nudge (×10 with ⇧)", ["←↑↓→"]],
      ["Done editing / deselect", ["Esc"]],
    ],
  },
  {
    title: "View",
    items: [
      ["Zoom in / out", ["⌘", "+ / −"]],
      ["Actual size", ["⌘", "0"]],
      ["Toggle pages", ["⌘", "\\"]],
      ["Toggle AI agent", ["⌘", "J"]],
      ["Start / stop voice notes", ["⇧", "⌘", "M"]],
    ],
  },
];

function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Hold Shift while dragging to keep lines straight and shapes square. Click an active drawing tool for its colours and sizes.</DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[60vh] gap-5 overflow-y-auto sm:grid-cols-2">
          {SHORTCUTS.map((group) => (
            <section key={group.title} className={cn(group.title === "Editing" && "sm:row-span-2")}>
              <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</h3>
              <ul className="space-y-1">
                {group.items.map(([label, keys]) => (
                  <li key={label} className="flex items-center justify-between gap-3 text-sm">
                    <span>{label}</span>
                    <span className="flex shrink-0 gap-0.5">
                      {keys.map((k) => (
                        <Kbd key={k}>{k}</Kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
