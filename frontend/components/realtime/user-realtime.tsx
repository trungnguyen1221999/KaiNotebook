"use client";

import { useRouter } from "next/navigation";

import { toast } from "@/components/ui/toast";
import { useHub } from "@/lib/realtime/use-hub";
import type { UserEvent } from "@/lib/realtime/types";

/**
 * Listens to the signed-in user's own channel on the backend and shows what happens there as a toast: a task finished, a notebook was
 * shared with them, their plan changed. On the dashboard (`refresh`) the page is also fetched again so lists, counts and the plan badge
 * are current; inside a notebook only the toast is shown, so what is being written isn't disturbed.
 */
export function UserRealtime({ refresh = false }: { refresh?: boolean }) {
  const router = useRouter();

  useHub("/hubs/me", {
    event: (event: UserEvent) => {
      const path = event.path;
      toast.add({
        title: event.message,
        type: event.kind === "TaskRun" && event.message.includes("didn't") ? "error" : "success",
        actionProps: path ? { children: "Open", onClick: () => router.push(path) } : undefined,
      });
      if (refresh) router.refresh();
    },
  });

  return null;
}
