import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/session";
import { browserEnabled, closeSession, touchSession } from "@/lib/browser/session";

export const runtime = "nodejs";

const bodySchema = z.object({
  sessionId: z.string().min(1).max(128),
  /** `touch`: the user is still using it (in control); `close`: end it now. */
  action: z.enum(["touch", "close"]),
});

/**
 * Lets the chat keep the user's cloud browser alive while they are in control,
 * and close it when they stop, start a new chat or leave (also sent as a beacon).
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to use the agent." }, { status: 401 });
  if (!(await browserEnabled(user.id))) return NextResponse.json({ error: "The cloud browser is not configured." }, { status: 503 });

  // Beacons arrive as text/plain, so parse the body by hand.
  const parsed = bodySchema.safeParse(await request.text().then((t) => JSON.parse(t)).catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { sessionId, action } = parsed.data;

  const ok = action === "close" ? await closeSession(sessionId, user.id) : await touchSession(sessionId, user.id);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Browser session not found." }, { status: 404 });
}
