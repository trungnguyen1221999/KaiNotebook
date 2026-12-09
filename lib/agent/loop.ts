import "server-only";

import OpenAI from "openai";
import type {
  ChatCompletionCreateParamsStreaming,
  ChatCompletionFunctionTool,
  ChatCompletionMessageFunctionToolCall,
  ChatCompletionMessageParam,
  ChatCompletionToolChoiceOption,
} from "openai/resources/chat/completions";

import type { AgentEvent, AgentModel } from "@/lib/agent/protocol";
import type { ProviderConfig } from "@/lib/agent/provider";

/**
 * The model ↔ tools loop shared by every agent surface: the notebook panel,
 * the dashboard assistant and unattended scheduled runs. Each surface brings
 * its own tools and decides what a tool call does; the loop streams text,
 * collects (possibly parallel) tool calls, runs them and feeds results back.
 */

export const MAX_TOKENS = 16_000;

/** A thinking block as the gateway streams it; sent back unchanged on the next turn so tool use can continue. */
type ReasoningDetail = { type: string; index?: number; text?: string; signature?: string; data?: string; format?: string; id?: string };
/** Gemini attaches a thought signature to tool calls; it must be sent back with them for tool use to continue. */
type ExtraContent = Record<string, unknown>;
type Delta = {
  content?: string | null;
  reasoning?: string | null;
  reasoning_details?: ReasoningDetail[];
  tool_calls?: { index?: number; id?: string; extra_content?: ExtraContent; function?: { name?: string; arguments?: string } }[];
};
/** Provider extensions to the Chat Completions request (thinking budgets). */
type ProviderParams = ChatCompletionCreateParamsStreaming & Record<string, unknown>;

/** A tool call as it streams in. `meta` is scratch space for the surface (e.g. a diagram's preview id). */
export type StreamingCall = { id: string; name: string; args: string; extra?: ExtraContent; meta: Record<string, unknown> };

export type LoopOptions = {
  client: OpenAI;
  provider: ProviderConfig;
  model: AgentModel;
  /** System prompt and conversation so far; tool turns are appended in place. */
  history: ChatCompletionMessageParam[];
  tools: ChatCompletionFunctionTool[];
  /** Turn limit; a tool may raise `limits.maxSteps` (browser tasks need one turn per action). */
  limits: { maxSteps: number };
  think: boolean;
  signal: AbortSignal;
  send: (event: AgentEvent) => void;
  /** Tool choice for a turn that may call tools (the final turn never can). */
  toolChoice?: (step: number) => ChatCompletionToolChoiceOption;
  /** True when the next turn must be the last (e.g. the user took the browser, or time is nearly up). */
  forceFinal?: () => boolean;
  /** A tool call's name is known. */
  onCallName?: (call: StreamingCall) => void;
  /** More of a tool call's arguments arrived. */
  onCallArgs?: (call: StreamingCall) => void;
  /** Runs one finished tool call and returns its JSON result for the model. */
  runTool: (call: StreamingCall) => Promise<object>;
};

const cached = (text: string) => ({ type: "text" as const, text, cache_control: { type: "ephemeral" } });

/** The system message, split so the stable part can be cached between turns where the provider supports it. */
export function systemMessage(provider: ProviderConfig, stable: string, dynamic: string): ChatCompletionMessageParam {
  return (
    provider.cacheControl
      ? { role: "system", content: [cached(stable), { type: "text", text: dynamic }] }
      : { role: "system", content: `${stable}\n\n${dynamic}` }
  ) as ChatCompletionMessageParam;
}

/** Marks the newest message as a cache point, so each tool turn rereads earlier turns from cache. */
function withCachePoint(history: ChatCompletionMessageParam[], provider: ProviderConfig): ChatCompletionMessageParam[] {
  if (!provider.cacheControl) return history;
  const last = history.at(-1);
  if (!last || (last.role !== "user" && last.role !== "tool") || typeof last.content !== "string" || !last.content) return history;
  return [...history.slice(0, -1), { ...last, content: [cached(last.content)] } as ChatCompletionMessageParam];
}

/** Runs the loop to its final answer and returns everything the model wrote. */
export async function runAgentLoop(o: LoopOptions): Promise<{ text: string }> {
  const { client, provider, history, tools, limits, send } = o;
  let all = "";

  for (let step = 0; step < limits.maxSteps; step++) {
    const last = step === limits.maxSteps - 1 || !!o.forceFinal?.();
    const params: ProviderParams = {
      model: provider.models[o.model],
      messages: withCachePoint(history, provider),
      stream: true,
      max_tokens: MAX_TOKENS,
      // No tools at all when there are none: an empty list is rejected.
      ...(tools.length
        ? {
            tools,
            // The last step may not call tools, so the run ends with an answer.
            tool_choice: last ? ("none" as const) : (o.toolChoice?.(step) ?? ("auto" as const)),
            ...(provider.parallelToolCalls ? { parallel_tool_calls: true } : {}),
          }
        : {}),
      ...(o.think ? provider.reasoning(o.model) : {}),
    };
    const stream = await client.chat.completions.create(params, { signal: o.signal });

    let text = "";
    let thinking = false;
    const reasoning = new Map<string, ReasoningDetail>();
    const calls: StreamingCall[] = [];
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta as Delta | undefined;
      if (!delta) continue;
      if (delta.reasoning && !thinking) {
        thinking = true;
        send({ t: "tool", name: "thinking", label: "Thinking" });
      }
      for (const d of delta.reasoning_details ?? []) {
        const key = `${d.type}:${d.index ?? 0}`;
        const into = reasoning.get(key);
        if (!into) reasoning.set(key, { ...d });
        else {
          if (d.text) into.text = (into.text ?? "") + d.text;
          if (d.data) into.data = (into.data ?? "") + d.data;
          if (d.signature) into.signature = d.signature;
          if (d.id) into.id = d.id;
          if (d.format) into.format = d.format;
        }
      }
      if (delta.content) {
        text += delta.content;
        send({ t: "text", v: delta.content });
      }
      for (const tc of delta.tool_calls ?? []) {
        // Gemini streams parallel calls whole and without an index: a new id starts a new call.
        const at =
          typeof tc.index === "number"
            ? tc.index
            : tc.id && !calls.some((c) => c?.id === tc.id)
              ? calls.length
              : Math.max(0, tc.id ? calls.findIndex((c) => c?.id === tc.id) : calls.length - 1);
        const slot = (calls[at] ??= { id: "", name: "", args: "", meta: {} });
        if (tc.id) slot.id = tc.id;
        if (tc.extra_content) slot.extra = tc.extra_content;
        if (tc.function?.name) {
          slot.name += tc.function.name;
          o.onCallName?.(slot);
        }
        if (tc.function?.arguments) {
          slot.args += tc.function.arguments;
          o.onCallArgs?.(slot);
        }
      }
    }
    all += text;

    const made = calls.filter((c) => c?.name);
    if (!made.length) break;

    made.forEach((c, i) => (c.id ||= `call_${step}_${i}`));
    const toolCalls: ChatCompletionMessageFunctionToolCall[] = made.map((c) => ({
      id: c.id,
      type: "function",
      function: { name: c.name, arguments: c.args || "{}" },
      ...(c.extra ? { extra_content: c.extra } : {}),
    }));
    history.push({
      role: "assistant",
      content: text || null,
      tool_calls: toolCalls,
      ...(reasoning.size ? { reasoning_details: [...reasoning.values()] } : {}),
    } as ChatCompletionMessageParam);
    for (const call of made) {
      const content = await o.runTool(call);
      history.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(content) });
    }
    // Keep paragraphs from separate steps apart in the streamed text.
    if (text && !text.endsWith("\n")) {
      send({ t: "text", v: "\n\n" });
      all += "\n\n";
    }
  }
  return { text: all.trim() };
}

/** A short, user-facing message for a failed model call. */
export function agentErrorMessage(err: unknown) {
  if (err instanceof OpenAI.APIError) {
    if (err.status === 402) return "AI credits are used up. Add credits to keep using the agent.";
    if (err.status === 401 || err.status === 403) return "The AI API key was rejected. Check the key in your .env file.";
    if (err.status === 429) return "Too many requests right now. Wait a moment and try again.";
    return err.message || "The model returned an error.";
  }
  return "Something went wrong while talking to the model.";
}

/** Streams `run`'s events to the client as newline-delimited JSON. */
export function ndjsonResponse(run: (send: (event: AgentEvent) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AgentEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The client went away; the abort signal ends the run.
        }
      };
      try {
        await run(send);
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by a cancelled reader.
        }
      }
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
