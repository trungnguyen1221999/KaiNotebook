"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { BrandIcon } from "@/components/ui/brand-icon";
import { renderDashboardUI } from "@/components/dashboard/agent-ui";
import { AgentPanel } from "@/components/workspace/agent/agent-panel";
import { useAgentChat } from "@/components/workspace/agent/use-agent-chat";
import type { Suggestion } from "@/components/workspace/agent/page-context";
import { cn } from "@/lib/utils";

/**
 * The AI agent sidebar on the dashboard: the notebook agent panel, talking to
 * the dashboard agent (notebooks, scheduled tasks, cloud browser). Mounted in
 * the dashboard layout so the conversation survives switching tabs.
 */

type DashboardAgent = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Opens the sidebar and sends `prompt`. */
  ask: (prompt: string) => void;
};

const Ctx = createContext<DashboardAgent | null>(null);
const OPEN_KEY = "dashboard:agent-open";

const SUGGESTIONS: Suggestion[] = [
  {
    label: "Daily trends digest",
    prompt: "Every morning at 8 AM, find trending Google topics and YouTube videos in my niche and write them into a notebook.",
    mode: "chat",
  },
  { label: "Weekly news roundup", prompt: "Every Monday morning, summarize last week's most important news in a topic I care about.", mode: "chat" },
  { label: "Create a notebook", prompt: "Create a new notebook for my research.", mode: "chat" },
  { label: "My scheduled tasks", prompt: "Show my scheduled tasks and how their last runs went.", mode: "chat" },
];

export function useDashboardAgent() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDashboardAgent must be used inside <DashboardAgentProvider>.");
  return ctx;
}

export function DashboardAgentProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpenState] = useState(false);
  const chat = useAgentChat({
    endpoint: "/api/agent/dashboard",
    extraBody: useCallback(() => ({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" }), []),
  });

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(OPEN_KEY);
    } catch {
      // Storage blocked: start closed.
    }
    if (saved !== "1" || window.matchMedia("(max-width: 1023px)").matches) return;
    const frame = requestAnimationFrame(() => setOpenState(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    try {
      window.localStorage.setItem(OPEN_KEY, next ? "1" : "0");
    } catch {
      // Not remembered.
    }
  }, []);

  const { send, busy } = chat;
  const ask = useCallback(
    (prompt: string) => {
      setOpen(true);
      if (!busy) void send(prompt, "chat");
    },
    [setOpen, send, busy],
  );

  const renderUI = useMemo(() => renderDashboardUI(chat), [chat]);
  const value = useMemo(() => ({ open, setOpen, ask }), [open, setOpen, ask]);

  return (
    <Ctx.Provider value={value}>
      <div className="flex min-h-svh">
        <div className="min-w-0 flex-1">{children}</div>
        {open && (
          <div
            className={cn(
              // Full screen on small screens; a docked column beside the content on large ones.
              "fixed inset-0 z-40 bg-background lg:sticky lg:top-0 lg:z-auto lg:h-svh lg:w-[420px] lg:shrink-0",
              "animate-in duration-200 fade-in-0 slide-in-from-right-4",
            )}
          >
            <AgentPanel
              chat={chat}
              onClose={() => setOpen(false)}
              subtitle="Notebooks & scheduled tasks"
              showModes={false}
              allowAttachments={false}
              placeholder="Ask, create a notebook, or schedule a task…"
              empty={{
                title: "What can I set up for you?",
                description:
                  "I can create notebooks, research the web, and schedule tasks that run on their own — like a morning digest written straight into a notebook.",
                suggestions: SUGGESTIONS,
              }}
              renderUI={renderUI}
            />
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

/** Header button that opens and closes the agent sidebar. */
export function AgentToggleButton({ className }: { className?: string }) {
  const { open, setOpen } = useDashboardAgent();
  return (
    <Button
      size="lg"
      variant="outline"
      aria-pressed={open}
      onClick={() => setOpen(!open)}
      className={cn(
        "rounded-xl px-3",
        open && "border-brand-accent/40 bg-brand-accent/[0.07] text-brand-accent hover:bg-brand-accent/10",
        className,
      )}
    >
      <BrandIcon className="size-5 rounded-md">
        <Sparkles className="size-3" />
      </BrandIcon>
      <span className="hidden sm:inline">AI Agent</span>
      <span className="sr-only sm:hidden">AI Agent</span>
    </Button>
  );
}

/** A button that opens the agent with a prompt, e.g. "Schedule with AI". */
export function AskAgentButton({ prompt, children, className, ...props }: React.ComponentProps<typeof Button> & { prompt: string }) {
  const { ask } = useDashboardAgent();
  return (
    <Button {...props} className={className} onClick={() => ask(prompt)}>
      {children}
    </Button>
  );
}
