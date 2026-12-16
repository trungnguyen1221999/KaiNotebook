import Link from "next/link";
import { Presentation } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

/** Shown on every admin page while the visitor is in the demo: what is different, and a way out. */
export function DemoBanner({ hours }: { hours: number }) {
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
      <Presentation className="size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-medium">You&apos;re in the admin demo.</span> Emails and keys are hidden, other people&apos;s accounts can&apos;t be changed, and what you make is deleted after {hours} hours.
      </p>
      <div className="flex items-center gap-2">
        <Link href="/dashboard" className="text-sm font-medium underline-offset-4 hover:underline">
          Open the notebooks
        </Link>
        <form action={signOutAction}>
          <Button type="submit" variant="outline" size="sm">
            Exit demo
          </Button>
        </form>
      </div>
    </div>
  );
}
