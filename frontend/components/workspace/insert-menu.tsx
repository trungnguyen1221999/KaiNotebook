"use client";

import { useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Add01Icon,
  CheckListIcon,
  FunctionSquareIcon,
  LeftToRightListBulletIcon,
  LeftToRightListNumberIcon,
  Link01Icon,
  SourceCodeIcon,
  Table01Icon,
} from "@hugeicons/core-free-icons";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type InsertKind = "table" | "code" | "equation" | "bullet" | "number" | "check";

const BLOCKS: { id: InsertKind | "link"; label: string; hint: string; icon: IconSvgElement }[] = [
  { id: "table", label: "Table", hint: "Rows and columns", icon: Table01Icon },
  { id: "link", label: "Link", hint: "Web page, video or image", icon: Link01Icon },
  { id: "code", label: "Code block", hint: "Syntax highlighted", icon: SourceCodeIcon },
  { id: "equation", label: "Equation", hint: "LaTeX, rendered with KaTeX", icon: FunctionSquareIcon },
];

const LISTS: { id: InsertKind; label: string; icon: IconSvgElement }[] = [
  { id: "bullet", label: "Bulleted list", icon: LeftToRightListBulletIcon },
  { id: "number", label: "Numbered list", icon: LeftToRightListNumberIcon },
  { id: "check", label: "Checklist", icon: CheckListIcon },
];

/** The "+" menu in the tools bar. */
export function InsertMenu({ onInsert, onInsertLink, className }: { onInsert: (kind: InsertKind) => void; onInsertLink: (url: string) => void; className?: string }) {
  const [linkOpen, setLinkOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                aria-label="Insert"
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-background hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-background data-popup-open:text-foreground",
                  className,
                )}
              />
            }
          >
            <HugeiconsIcon icon={Add01Icon} size={18} strokeWidth={1.75} />
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={8}>
            Insert
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="center" sideOffset={8} className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Blocks</DropdownMenuLabel>
            {BLOCKS.map((b) => (
              <DropdownMenuItem key={b.id} onClick={() => (b.id === "link" ? setLinkOpen(true) : onInsert(b.id))} className="py-1.5">
                <span className="flex size-8 items-center justify-center rounded-md border bg-background">
                  <HugeiconsIcon icon={b.icon} strokeWidth={1.75} />
                </span>
                <span className="flex flex-col">
                  <span className="font-medium">{b.label}</span>
                  <span className="text-xs text-muted-foreground">{b.hint}</span>
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Lists</DropdownMenuLabel>
            {LISTS.map((l) => (
              <DropdownMenuItem key={l.id} onClick={() => onInsert(l.id)}>
                <HugeiconsIcon icon={l.icon} strokeWidth={1.75} />
                {l.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <LinkDialog open={linkOpen} onOpenChange={setLinkOpen} onSubmit={onInsertLink} />
    </>
  );
}

function LinkDialog({ open, onOpenChange, onSubmit }: { open: boolean; onOpenChange: (open: boolean) => void; onSubmit: (url: string) => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = url.trim();
    try {
      const parsed = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      if (!parsed.hostname.includes(".")) throw new Error();
      onSubmit(parsed.href);
      onOpenChange(false);
      setUrl("");
      setError(null);
    } catch {
      setError("Enter a full link, like https://example.com");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>Add a link</DialogTitle>
            <DialogDescription>Paste a web page, YouTube, Vimeo or Loom video, or an image link. You can also paste links straight onto the page.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Input
              autoFocus
              type="text"
              inputMode="url"
              placeholder="https://"
              value={url}
              aria-label="Link"
              aria-invalid={!!error}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!url.trim()}>
              Add link
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
