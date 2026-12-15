"use client";

import { useEffect, useRef, useState } from "react";
import { HttpTransportType, HubConnectionBuilder, LogLevel, type HubConnection } from "@microsoft/signalr";

import { backendUrl } from "@/lib/auth/constants";

export type HubStatus = "connecting" | "live" | "reconnecting" | "offline";

/** What an open connection is let to run before it is closed and opened again, so the backend checks who is on the other end again. */
const MAX_AGE_MS = 30 * 60_000;
/** After a failed start, how long to wait before trying again. */
const RETRY_MS = 15_000;

/** Asks the frontend's server for a ticket; it lasts two minutes and is used once, to open the connection. */
async function getTicket(): Promise<string> {
  const res = await fetch("/api/realtime/ticket", { method: "POST", cache: "no-store" });
  if (!res.ok) throw new Error("No ticket");
  return ((await res.json()) as { ticket: string }).ticket;
}

type Handlers = Record<string, (...args: never[]) => void>;

/**
 * Keeps a SignalR connection to the backend open while the component is mounted: it signs in with a ticket, reconnects by itself
 * (with a new ticket each time), closes and reopens every half hour, and reports where it stands. `handlers` maps a server method name to
 * what to do with it; they may change between renders without reconnecting. When the connection can't be made (WebSockets blocked, the
 * backend down) the status says `offline` and the caller should fall back to asking again on a timer.
 */
export function useHub(path: string, handlers: Handlers): HubStatus {
  // Without a backend address there is nothing to connect to (the value is fixed at build time, so server and browser agree).
  const [status, setStatus] = useState<HubStatus>(() => (process.env.NEXT_PUBLIC_API_URL ? "connecting" : "offline"));
  const latest = useRef(handlers);

  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_API_URL) return;

    let stopped = false;
    let connection: HubConnection | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let rotate: ReturnType<typeof setTimeout> | undefined;

    const open = async () => {
      const next = new HubConnectionBuilder()
        // WebSockets only: the ticket then travels in the query string, and nothing else is needed.
        .withUrl(backendUrl(path), { accessTokenFactory: getTicket, transport: HttpTransportType.WebSockets, skipNegotiation: true, withCredentials: false })
        .withAutomaticReconnect([0, 2_000, 5_000, 10_000, 30_000])
        .configureLogging(LogLevel.Warning)
        .build();

      // Each call goes to whatever the latest handler for that name is.
      for (const name of Object.keys(latest.current)) next.on(name, (...args: unknown[]) => (latest.current[name] as (...a: unknown[]) => void)?.(...args));
      next.onreconnecting(() => !stopped && setStatus("reconnecting"));
      next.onreconnected(() => !stopped && setStatus("live"));
      next.onclose(() => {
        if (stopped || connection !== next) return;
        setStatus("offline");
        retry = setTimeout(() => void open(), RETRY_MS);
      });

      try {
        await next.start();
      } catch {
        if (stopped) return;
        setStatus("offline");
        retry = setTimeout(() => void open(), RETRY_MS);
        return;
      }

      if (stopped) {
        void next.stop();
        return;
      }

      connection = next;
      setStatus("live");
      rotate = setTimeout(() => {
        const old = connection;
        connection = null;
        void old?.stop().then(() => {
          if (!stopped) void open();
        });
      }, MAX_AGE_MS);
    };

    void open();

    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(rotate);
      void connection?.stop();
    };
  }, [path]);

  return status;
}
