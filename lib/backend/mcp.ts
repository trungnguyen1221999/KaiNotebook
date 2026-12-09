import "server-only";

import { CLOUDHIKE_ORIGIN } from "@/lib/backend/config";

/**
 * Minimal client for the CloudHike MCP server (Streamable HTTP, JSON-RPC),
 * called with a user's Connect access token. Docs: https://cloudhike.dev/docs/md/mcp
 */

const MCP_URL = `${CLOUDHIKE_ORIGIN}/api/mcp`;
const PROTOCOL_VERSION = "2025-06-18";

export class CloudHikeError extends Error {
  constructor(
    message: string,
    public kind: "unauthorized" | "rate_limited" | "tool" | "network",
  ) {
    super(message);
    this.name = "CloudHikeError";
  }
}

type RpcMessage = {
  id?: number;
  result?: { content?: { type: string; text?: string }[]; structuredContent?: unknown; isError?: boolean };
  error?: { message?: string };
};

async function post(token: string, body: Record<string, unknown>, sessionId?: string) {
  let res: Response;
  try {
    res = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(sessionId ? { "mcp-session-id": sessionId, "mcp-protocol-version": PROTOCOL_VERSION } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...body }),
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new CloudHikeError("Couldn't reach CloudHike. Check your connection and try again.", "network");
  }
  if (res.status === 401 || res.status === 403) throw new CloudHikeError("CloudHike access was revoked.", "unauthorized");
  if (res.status === 429) throw new CloudHikeError("CloudHike is rate limiting requests. Try again in a minute.", "rate_limited");
  if (!res.ok && res.status !== 202) throw new CloudHikeError(`CloudHike returned ${res.status}.`, "network");

  const sid = res.headers.get("mcp-session-id") ?? sessionId;
  if (body.id === undefined) return { sid, msg: null };

  const text = await res.text();
  let msg: RpcMessage | null = null;
  if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) {
    // One SSE event per JSON-RPC message; keep the response to our request.
    for (const event of text.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) continue;
      try {
        const parsed = JSON.parse(data) as RpcMessage;
        if (parsed.id === body.id) msg = parsed;
      } catch {
        // not a JSON-RPC message
      }
    }
  } else {
    try {
      msg = JSON.parse(text) as RpcMessage;
    } catch {
      msg = null;
    }
  }
  if (!msg) throw new CloudHikeError("CloudHike sent an unexpected response.", "network");
  return { sid, msg };
}

export type McpSession = { call: <T = unknown>(name: string, args?: Record<string, unknown>) => Promise<T> };

/** Opens an MCP session with the user's token. */
export async function openMcp(token: string): Promise<McpSession> {
  const init = await post(token, {
    id: 1,
    method: "initialize",
    params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "agentic-notebook", version: "1.0.0" } },
  });
  if (init.msg?.error) throw new CloudHikeError(init.msg.error.message || "CloudHike refused the connection.", "network");
  const sid = init.sid;
  await post(token, { method: "notifications/initialized" }, sid);

  let next = 2;
  return {
    async call<T>(name: string, args: Record<string, unknown> = {}) {
      const { msg } = await post(token, { id: next++, method: "tools/call", params: { name, arguments: args } }, sid);
      if (msg?.error) throw new CloudHikeError(msg.error.message || "CloudHike reported an error.", "tool");
      const text = msg?.result?.content?.find((c) => c.type === "text")?.text ?? "";
      if (msg?.result?.isError) throw new CloudHikeError(text || "CloudHike reported an error.", "tool");
      if (msg?.result?.structuredContent !== undefined) return msg.result.structuredContent as T;
      try {
        return JSON.parse(text) as T;
      } catch {
        return text as T;
      }
    },
  };
}

/** Reads a get_environment result (dotenv text, or an object holding it) into a record. */
export function toEnvRecord(result: unknown): Record<string, string> {
  if (typeof result === "string") return parseDotenv(result);
  if (result && typeof result === "object") {
    const obj = result as Record<string, unknown>;
    for (const k of ["env", "dotenv", "content", "text"]) if (typeof obj[k] === "string") return parseDotenv(obj[k] as string);
    const vars = (obj.variables ?? obj) as Record<string, unknown>;
    if (vars && typeof vars === "object" && !Array.isArray(vars)) {
      return Object.fromEntries(Object.entries(vars).filter((e): e is [string, string] => typeof e[1] === "string"));
    }
  }
  return {};
}

function parseDotenv(text: string) {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
      if (m[2].trim().startsWith('"')) value = value.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    }
    out[m[1]] = value;
  }
  return out;
}
