"use client";

import { Share, SquarePlus } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** iPhone and iPad have no install prompt, so this shows the manual steps. */
export function IosInstallDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Install Kai NoteBook</DialogTitle>
          <DialogDescription>Add it to your Home Screen to open it like an app.</DialogDescription>
        </DialogHeader>
        <ol className="space-y-3 text-sm">
          <li className="flex items-center gap-3">
            <Share className="size-5 shrink-0 text-brand-accent" />
            <span>1. Tap the browser&apos;s Share button.</span>
          </li>
          <li className="flex items-center gap-3">
            <SquarePlus className="size-5 shrink-0 text-brand-accent" />
            <span>2. Choose “Add to Home Screen”, then tap Add.</span>
          </li>
        </ol>
      </DialogContent>
    </Dialog>
  );
}
