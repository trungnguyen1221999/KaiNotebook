import { NextResponse, type NextRequest } from "next/server";

import { agentErrorMessage, ndjsonResponse } from "@/lib/agent/loop";
import { runNotebookAgent } from "@/lib/agent/notebook-agent";
import { agentRequestSchema } from "@/lib/agent/protocol";
import { aiClientFor } from "@/lib/agent/provider";
import { getCurrentUser } from "@/lib/auth/session";
import { reserveAiUse } from "@/lib/billing/service";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Streams an agent reply as newline-delimited JSON (`AgentEvent`s). In write
 * mode the model calls notebook tools; each validated call is streamed as an
 * op, and the client applies the whole run as one undo step. Large attached
 * documents are searched and read with tools rather than sent whole.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to use the agent." }, { status: 401 });

  const ai = await aiClientFor(user.id);
  if ("missing" in ai) return NextResponse.json({ error: `AI is not configured. Set ${ai.missing}.` }, { status: 503 });

  const parsed = agentRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  // Plan limits: one AI use per request, taken before any work (given back if the run fails).
  const usage = await reserveAiUse(user.id);
  if (!usage.ok) return NextResponse.json({ error: usage.error, limit: "ai" }, { status: 402 });

  return ndjsonResponse(async (send) => {
    try {
      await runNotebookAgent({
        ...parsed.data,
        userId: user.id,
        client: ai.client,
        provider: ai.config,
        signal: request.signal,
        send,
      });
      send({ t: "done" });
    } catch (err) {
      if (!request.signal.aborted) {
        console.error("Agent run failed", err);
        await usage.release();
        send({ t: "error", message: agentErrorMessage(err) });
      }
    }
  });
}
