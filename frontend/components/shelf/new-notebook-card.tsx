"use client";

import { Plus } from "lucide-react";

import { useCreateNotebook } from "@/components/notebooks/create-notebook-dialog";

export function NewNotebookCard() {
  const open = useCreateNotebook();

  return (
    <button
      type="button"
      onClick={open}
      className="group flex flex-col gap-3 rounded-2xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="relative flex aspect-[3/4] w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-l-md rounded-r-2xl border-2 border-dashed border-border bg-muted/40 transition-all duration-300 group-hover:-translate-y-1 group-hover:border-brand-accent/60 group-hover:bg-brand-accent/5">
        <span className="flex size-12 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm ring-1 ring-border transition-colors group-hover:bg-brand group-hover:text-brand-foreground group-hover:ring-transparent">
          <Plus className="size-5" />
        </span>
        <span className="text-sm font-medium text-muted-foreground group-hover:text-foreground">
          New notebook
        </span>
      </div>
      <div className="space-y-0.5 px-1">
        <p className="text-sm font-medium">Create notebook</p>
        <p className="text-xs text-muted-foreground">Pick a cover and template</p>
      </div>
    </button>
  );
}
