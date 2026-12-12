import { GoogleButton } from "@/components/auth/google-button";

/** The sign-in screen for someone opening a shared notebook link without being signed in. */
export function SharedNotebookSignIn({
  notebookId,
  title,
  emoji,
  ownerName,
}: {
  notebookId: string;
  title: string;
  emoji: string;
  ownerName: string | null;
}) {
  const sharer = ownerName?.trim() || "Someone";

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{sharer} shared a notebook with you</h1>
        <p className="text-sm text-muted-foreground">Sign in to open it.</p>
      </div>

      <div className="flex items-center gap-3 rounded-2xl border bg-muted/40 p-3.5">
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-background text-2xl ring-1 ring-border">
          {emoji}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{title}</p>
          <p className="truncate text-sm text-muted-foreground">Shared by {sharer}</p>
        </div>
      </div>

      <div className="space-y-3">
        <GoogleButton next={`/notebooks/${notebookId}`} label="Continue with Google to open" />
        <p className="text-center text-xs text-muted-foreground">
          Use the Google account with the email address this was shared with.
        </p>
      </div>
    </div>
  );
}
