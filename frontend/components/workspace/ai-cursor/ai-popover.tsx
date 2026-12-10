"use client";

import { useRef } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { AiMagicIcon, BubbleChatIcon, Cancel01Icon, StickyNote02Icon } from "@hugeicons/core-free-icons";

import { ToolButton } from "@/components/workspace/tool-button";
import { useFloatOverSelection } from "@/components/workspace/use-float-over-selection";
import type { PageElement } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

type Props = {
  elements: PageElement[];
  scrollEl: React.RefObject<HTMLElement | null>;
  onExplain: () => void;
  onAsk: () => void;
  onClear: () => void;
};

/** What the AI can do with the AI cursor's selection, floating next to it. */
export function AiPopover({ elements, scrollEl, onExplain, onAsk, onClear }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useFloatOverSelection(ref, elements, scrollEl);

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="AI actions for the selection"
      onMouseDown={(e) => e.preventDefault()}
      style={{ visibility: "hidden" }}
      className="fixed top-0 left-0 z-10 flex items-center gap-1 rounded-xl border border-brand-accent/30 bg-background/95 p-1 shadow-lg shadow-brand/10 backdrop-blur-xl dark:shadow-black/40"
    >
      <span className="flex h-8 items-center gap-1.5 pr-1.5 pl-2 text-xs font-medium whitespace-nowrap text-muted-foreground tabular-nums">
        <HugeiconsIcon icon={AiMagicIcon} size={14} strokeWidth={2} className="text-brand-accent" />
        {elements.length} selected
      </span>
      <Action icon={StickyNote02Icon} label="Explain" hint="Add a short explanation next to it" onClick={onExplain} primary />
      <Action icon={BubbleChatIcon} label="Ask AI" hint="Ask the agent about it" onClick={onAsk} />
      <ToolButton icon={Cancel01Icon} label="Clear selection" shortcut="Esc" side="top" onClick={onClear} />
    </div>
  );
}

function Action({ icon, label, hint, onClick, primary }: { icon: IconSvgElement; label: string; hint: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      title={hint}
      onClick={onClick}
      className={cn(
        "flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        primary
          ? "bg-brand text-brand-foreground shadow-sm shadow-brand/30 hover:brightness-110"
          : "text-brand-accent hover:bg-brand-accent/10",
      )}
    >
      <HugeiconsIcon icon={icon} size={15} strokeWidth={2} />
      {label}
    </button>
  );
}
