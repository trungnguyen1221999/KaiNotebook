import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { runDashboardAgent } from "@/lib/agent/dashboard-agent";
import { agentErrorMessage, ndjsonResponse } from "@/lib/agent/loop";
import { AGENT_MODELS, DEFAULT_MODEL, type AgentModel } from "@/lib/agent/protocol";
import { aiClientFor } from "@/lib/agent/provider";
import { getCurrentUser } from "@/lib/auth/session";
import { reserveAiUse } from "@/lib/billing/service";

export const runtime = "nodejs";
export const maxDuration = 300;

const requestSchema = z.object({
  model: z.enum(AGENT_MODELS.map((m) => m.id) as [AgentModel, ...AgentModel[]]).default(DEFAULT_MODEL),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(60_000) }))
    .min(1)
    .max(60),
  timezone: z.string().max(64).default("UTC"),
  browserSessionId: z.string().max(128).optional(),
});

/** The dashboard assistant, streamed as newline-delimited JSON `AgentEvent`s like `/api/agent`. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to use the agent." }, { status: 401 });

  const ai = await aiClientFor(user.id);
  if ("missing" in ai) return NextResponse.json({ error: `AI is not configured. Set ${ai.missing}.` }, { status: 503 });

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  // Plan limits: one AI use per request, taken before any work (given back if the run fails).
  const usage = await reserveAiUse(user.id);
  if (!usage.ok) return NextResponse.json({ error: usage.error, limit: "ai" }, { status: 402 });

  return ndjsonResponse(async (send) => {
    try {
      await runDashboardAgent({
        ...parsed.data,
        userId: user.id,
        userName: user.name,
        client: ai.client,
        provider: ai.config,
        signal: request.signal,
        send,
      });
      send({ t: "done" });
    } catch (err) {
      if (!request.signal.aborted) {
        console.error("Dashboard agent failed", err);
        await usage.release();
        send({ t: "error", message: agentErrorMessage(err) });
      }
    }
  });
}
