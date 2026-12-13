"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { useBilling } from "@/components/billing/billing-provider";
import { useIsGuest } from "@/components/dashboard/account-context";
import { ScheduleForm } from "@/components/scheduler/schedule-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { createScheduledTask } from "@/lib/scheduler/actions";
import type { NotebookOption, ScheduleDraft } from "@/lib/scheduler/types";

/** A starting point for the form: what the task does and how often, so an example can prefill it. */
export type TaskPreset = Partial<Pick<ScheduleDraft, "name" | "instructions" | "frequency">>;

function blankDraft(notebooks: NotebookOption[], preset?: TaskPreset): ScheduleDraft {
  return {
    name: "",
    instructions: "",
    frequency: { kind: "daily", time: "08:00" },
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    destination: notebooks.length ? { kind: "existing", notebookId: notebooks[0].id } : { kind: "new", title: "" },
    template: "blank",
    notifyByEmail: true,
    ...preset,
  };
}

/** Opens the schedule form to set up a task by hand, optionally prefilled from an example. */
export function NewTaskButton({
  notebooks,
  preset,
  ...props
}: React.ComponentProps<typeof Button> & { notebooks: NotebookOption[]; preset?: TaskPreset }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const guest = useIsGuest();
  const { entitlements, openUpgrade } = useBilling();
  // A guest has to sign in first, and a plan only allows so many tasks at once.
  const openForm = () => {
    if (guest) return openUpgrade("signin");
    if (entitlements?.tasks.limit != null && entitlements.tasks.used >= entitlements.tasks.limit) return openUpgrade("tasks");
    setOpen(true);
  };
  return (
    <>
      <Button {...props} onClick={openForm}>
        {props.children ?? (
          <>
            <Plus data-icon="inline-start" />
            New task
          </>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto rounded-2xl sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">New scheduled task</DialogTitle>
            <DialogDescription>The AI agent runs this on its own: it searches the web and YouTube, then writes into a notebook.</DialogDescription>
          </DialogHeader>
          {open && (
            <ScheduleForm
              initial={blankDraft(notebooks, preset)}
              notebooks={notebooks}
              submitLabel="Schedule task"
              onCancel={() => setOpen(false)}
              onSubmit={async (draft) => {
                const result = await createScheduledTask(draft);
                if (result.ok) {
                  setOpen(false);
                  toast.add({ title: `Scheduled “${result.task.name}”` });
                  router.push(`/dashboard/tasks/${result.task.id}`);
                }
                return result;
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
