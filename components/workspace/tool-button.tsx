"use client";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type ToolButtonProps = {
  icon: IconSvgElement;
  label: string;
  shortcut?: string;
  /** Shows the pressed style and sets `aria-pressed`. Omit for plain action buttons. */
  active?: boolean;
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
  iconClassName?: string;
  disabled?: boolean;
  onClick?: () => void;
};

/** A square icon button with a tooltip, used across the workspace chrome. */
export function ToolButton({
  icon,
  label,
  shortcut,
  active,
  side = "bottom",
  className,
  iconClassName,
  disabled,
  onClick,
}: ToolButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-pressed={active}
            disabled={disabled}
            onClick={onClick}
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none",
              "hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40",
              active && "bg-foreground text-background hover:bg-foreground hover:text-background",
              className,
            )}
          />
        }
      >
        <HugeiconsIcon icon={icon} size={18} strokeWidth={1.75} className={iconClassName} />
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={8}>
        {label}
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  );
}
