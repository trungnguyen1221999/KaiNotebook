import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

export const runtime = "nodejs";

/**
 * Reads the text of a PDF, Word or plain-text document for the agent chat. The .NET backend does all of it: either
 * a file sent as form data, or `{ key, name }` (JSON) for a file already uploaded to a notebook, which it reads from
 * storage after checking the user may open that notebook. Nothing is stored: the text goes back to the browser, which
 * sends it as context with each message. This route only carries the request, since the browser holds no backend token.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to attach documents." }, { status: 401 });

  try {
    if (request.headers.get("content-type")?.startsWith("application/json")) {
      const body = (await request.json().catch(() => null)) as { key?: unknown; name?: unknown } | null;
      if (typeof body?.key !== "string" || typeof body.name !== "string") return NextResponse.json({ error: "No file was sent." }, { status: 400 });
      const res = await backendApi("/api/documents/extract-stored", { method: "POST", body: JSON.stringify({ key: body.key, name: body.name }) });
      return NextResponse.json(await res.json());
    }

    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No file was sent." }, { status: 400 });
    const upload = new FormData();
    upload.append("file", file, file.name);
    const res = await backendApi("/api/documents/extract", { method: "POST", body: upload });
    return NextResponse.json(await res.json());
  } catch (err) {
    if (err instanceof BackendApiError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("Could not read the document on the backend", err);
    return NextResponse.json({ error: "Couldn't read that document." }, { status: 502 });
  }
}
