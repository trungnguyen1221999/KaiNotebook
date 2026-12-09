"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EllipsisVertical, Pencil, Trash2, TriangleAlert } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { deleteNotebook, renameNotebook } from "@/lib/notebooks/actions";
import { cn } from "@/lib/utils";

/** The ⋮ menu on a shelf notebook: rename or delete. */
export function NotebookActions({
  id,
  title,
  className,
}: {
  id: string;
  title: string;
  className?: string;
}) {
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Options for ${title}`}
          className={cn(
            "flex size-8 items-center justify-center rounded-full bg-black/25 text-white ring-1 ring-white/25 backdrop-blur-md transition-all duration-300 outline-none",
            "hover:bg-black/40 focus-visible:ring-3 focus-visible:ring-white/70 data-popup-open:bg-black/45",
            // Always visible on touch screens; on hover-capable devices, reveal on hover/focus.
            "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:data-popup-open:opacity-100",
            className,
          )}
        >
          <EllipsisVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6} className="w-44">
          <DropdownMenuItem className="py-1.5" onClick={() => setDialog("rename")}>
            <Pencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" className="py-1.5" onClick={() => setDialog("delete")}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <RenameDialog id={id} title={title} open={dialog === "rename"} onOpenChange={(o) => setDialog(o ? "rename" : null)} />
      <DeleteDialog id={id} title={title} open={dialog === "delete"} onOpenChange={(o) => setDialog(o ? "delete" : null)} />
    </>
  );
}

type DialogProps = {
  id: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function RenameDialog({ id, title, open, onOpenChange }: DialogProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(title);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const trimmed = value.trim();
  const unchanged = trimmed === title;

  function handleOpenChange(next: boolean) {
    if (pending) return;
    if (next) {
      // Start from the current name each time the dialog opens.
      setValue(title);
      setError(null);
    }
    onOpenChange(next);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!trimmed) return setError("Give your notebook a name.");
    if (unchanged) return onOpenChange(false);

    startTransition(async () => {
      const result = await renameNotebook(id, trimmed);
      if (!result.ok) return setError(result.error);
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="rounded-2xl sm:max-w-md"
        initialFocus={inputRef}
      >
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Rename notebook</DialogTitle>
            <DialogDescription>Choose a new name for “{title}”.</DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <label htmlFor={`rename-${id}`} className="sr-only">
              Notebook name
            </label>
            <Input
              ref={inputRef}
              id={`rename-${id}`}
              value={value}
              maxLength={80}
              autoComplete="off"
              onFocus={(e) => e.currentTarget.select()}
              disabled={pending}
              aria-invalid={Boolean(error)}
              aria-describedby={`rename-${id}-hint`}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              className="h-10 rounded-xl px-3 text-base"
            />
            <p
              id={`rename-${id}-hint`}
              aria-live="polite"
              className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}
            >
              {error ?? `${value.length}/80`}
            </p>
          </div>

          <DialogFooter>
            <DialogClose disabled={pending} render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending || !trimmed}>
              {pending && <Spinner data-icon="inline-start" />}
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ id, title, open, onOpenChange }: DialogProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleOpenChange(next: boolean) {
    if (pending) return;
    if (next) setError(null);
    onOpenChange(next);
  }

  function onDelete() {
    startTransition(async () => {
      const result = await deleteNotebook(id);
      if (!result.ok) return setError(result.error);
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent className="rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <Trash2 />
          </AlertDialogMedia>
          <AlertDialogTitle>Delete “{title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes the notebook and its cover image. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            disabled={pending}
            onClick={onDelete}
            className="bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30"
          >
            {pending && <Spinner data-icon="inline-start" />}
            {pending ? "Deleting…" : "Delete notebook"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
