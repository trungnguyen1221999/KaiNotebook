import { NextResponse } from "next/server";

import { BackendApiError, backendApi } from "@/lib/notebooks/api";

/**
 * A short-lived ticket for opening a realtime connection (SignalR) straight from the browser. The browser can't read the session cookie
 * (it is HttpOnly), so this server-side route asks the backend for the ticket with the cookie's token and hands over only the ticket,
 * which lasts two minutes and opens nothing but the connection. A reconnect comes back here for a new one.
 */
export async function POST() {
  try {
    const res = await backendApi("/api/realtime/ticket", { method: "POST" });
    const { ticket } = (await res.json()) as { ticket: string };
    return NextResponse.json({ ticket }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const status = err instanceof BackendApiError ? err.status : 502;
    return NextResponse.json({ message: "Couldn't open the live connection." }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
