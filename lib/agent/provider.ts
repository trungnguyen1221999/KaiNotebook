import "server-only";

import OpenAI from "openai";

import type { AgentModel } from "@/lib/agent/protocol";
import { userAiEnv } from "@/lib/backend/service";

/**
 * Which AI backend the agent talks to, picked with `AI_PROVIDER` in `.env`:
 * - `gemini` (default): Google's Gemini API directly, through its OpenAI-compatible endpoint.
 * - `cloudhike`: the CloudHike AI gateway (Claude models).
 * Both speak Chat Completions, so one OpenAI client serves either.
 */
export type AIProvider = "gemini" | "cloudhike";

export type ProviderConfig = {
  provider: AIProvider;
  /** The provider's model id for each model tier the panel offers. */
  models: Record<AgentModel, string>;
  /** Anthropic-style `cache_control` on content parts (the gateway passes them on; Gemini rejects them). */
  cacheControl: boolean;
  /** How a thinking budget is requested for one turn. */
  reasoning: (tier: AgentModel) => Record<string, unknown>;
  /** Accepts `parallel_tool_calls` (Gemini calls tools in parallel on its own and rejects the field). */
  parallelToolCalls: boolean;
};

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";

export function aiProvider(): AIProvider {
  return process.env.AI_PROVIDER?.trim().toLowerCase() === "cloudhike" ? "cloudhike" : "gemini";
}

function config(provider: AIProvider): ProviderConfig {
  if (provider === "cloudhike") {
    const budget: Record<AgentModel, number> = { fast: 2_048, smart: 4_096 };
    return {
      provider,
      models: { fast: "anthropic/claude-haiku-5.5", smart: "anthropic/claude-sonnet-5.5" },
      cacheControl: true,
      reasoning: (tier) => ({ reasoning: { max_tokens: budget[tier] } }),
      parallelToolCalls: true,
    };
  }
  return {
    provider,
    models: {
      fast: process.env.GEMINI_MODEL_FAST || "gemini-2.5-flash",
      smart: process.env.GEMINI_MODEL_SMART || "gemini-2.5-pro",
    },
    cacheControl: false,
    // Kept low so replies stay quick; Gemini caches repeated prompt prefixes on its own.
    reasoning: () => ({ reasoning_effort: "low" }),
    parallelToolCalls: false,
  };
}

let cached: { client: OpenAI; config: ProviderConfig } | null = null;

/** The configured client, or null with the names of the missing env vars. */
export function aiClient(): { client: OpenAI; config: ProviderConfig } | { missing: string } {
  if (cached) return cached;
  const provider = aiProvider();
  const [baseURL, apiKey, missing] =
    provider === "gemini"
      ? [process.env.GEMINI_BASE_URL || GEMINI_BASE_URL, process.env.GEMINI_API_KEY, "GEMINI_API_KEY"]
      : [process.env.AI_BASE_URL, process.env.AI_API_KEY, "AI_BASE_URL and AI_API_KEY"];
  if (!baseURL || !apiKey) return { missing };
  cached = { client: new OpenAI({ baseURL, apiKey }), config: config(provider) };
  return cached;
}

const ownClients = new Map<string, OpenAI>();

/**
 * The AI client for one user: their own CloudHike AI key when they connected
 * their backend ("Connect to CloudHike"), so usage goes to their credits;
 * otherwise the platform's configured provider.
 */
export async function aiClientFor(userId: string): Promise<{ client: OpenAI; config: ProviderConfig } | { missing: string }> {
  const own = await userAiEnv(userId);
  if (!own) return aiClient();
  const id = `${own.baseURL}|${own.apiKey}`;
  let client = ownClients.get(id);
  if (!client) {
    client = new OpenAI({ baseURL: own.baseURL, apiKey: own.apiKey });
    ownClients.set(id, client);
  }
  return { client, config: config("cloudhike") };
}
