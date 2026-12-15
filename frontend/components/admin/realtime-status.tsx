import type { HubStatus } from "@/lib/realtime/use-hub";
import { cn } from "@/lib/utils";

const TEXT: Record<HubStatus, { label: string; dot: string }> = {
  live: { label: "Live · updates as it happens", dot: "bg-emerald-500" },
  connecting: { label: "Connecting…", dot: "bg-amber-500" },
  reconnecting: { label: "Reconnecting…", dot: "bg-amber-500" },
  offline: { label: "Offline · refreshing every 10 seconds", dot: "bg-muted-foreground/50" },
};

/** Whether the realtime connection is up. Without it the page asks again every 10 seconds, so it is never frozen. */
export function RealtimeStatus({ status }: { status: HubStatus }) {
  const { label, dot } = TEXT[status];
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <span className="relative flex size-2" aria-hidden>
        {status === "live" && <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" />}
        <span className={cn("relative inline-flex size-2 rounded-full", dot)} />
      </span>
      {label}
    </p>
  );
}
