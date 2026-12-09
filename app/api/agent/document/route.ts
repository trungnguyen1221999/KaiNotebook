import { NextResponse, type NextRequest } from "next/server";

import { DOCUMENT_LIMIT_BYTES, DOCUMENT_TEXT_LIMIT, type AgentDocument } from "@/lib/agent/protocol";
import { getCurrentUser } from "@/lib/auth/session";
import { assetStore } from "@/lib/notebooks/assets";
import { UPLOAD_LIMITS } from "@/lib/notebooks/elements";
import { headObject, presignDownload } from "@/lib/storage/s3";

export const runtime = "nodejs";

const TEXT_EXT = /\.(txt|md|markdown|csv|json)$/i;

/**
 * Extracts the text of a PDF, Word or plain-text document for the agent chat:
 * either a file sent as form data, or `{ key, name }` (JSON) for a file already
 * uploaded to a notebook, which is read from storage.
 * Nothing is stored: the text goes back to the browser, which sends it as
 * context with each message.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to attach documents." }, { status: 401 });

  let name: string;
  let type: string;
  let bytes: Uint8Array;
  if (request.headers.get("content-type")?.startsWith("application/json")) {
    const body = (await request.json().catch(() => null)) as { key?: unknown; name?: unknown } | null;
    if (typeof body?.key !== "string" || typeof body.name !== "string") return NextResponse.json({ error: "No file was sent." }, { status: 400 });
    name = body.name.slice(0, 255);
    try {
      const store = await assetStore(user, body.key);
      const bucket = store?.bucket();
      const head = bucket ? await headObject(bucket, body.key) : null;
      if (!bucket || !head) return NextResponse.json({ error: "That file is no longer available." }, { status: 404 });
      if (head.size > UPLOAD_LIMITS.fileBytes) return NextResponse.json({ error: "That file is too large to read." }, { status: 413 });
      const res = await fetch(await presignDownload(bucket, body.key));
      if (!res.ok) throw new Error(`Storage returned ${res.status}`);
      type = head.contentType;
      bytes = new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      console.error("Could not load the uploaded file", err);
      return NextResponse.json({ error: "Couldn't load that file. Please try again." }, { status: 503 });
    }
  } else {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No file was sent." }, { status: 400 });
    if (file.size > DOCUMENT_LIMIT_BYTES) return NextResponse.json({ error: "Documents must be 5 MB or smaller." }, { status: 413 });
    name = file.name.slice(0, 255);
    type = file.type;
    bytes = new Uint8Array(await file.arrayBuffer());
  }

  try {
    let pages: string[];
    if (type === "application/pdf" || /\.pdf$/i.test(name)) {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(bytes);
      pages = (await extractText(pdf, { mergePages: false })).text;
    } else if (/\.docx$/i.test(name) || type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      pages = [value];
    } else if (TEXT_EXT.test(name) || type.startsWith("text/")) {
      pages = [new TextDecoder().decode(bytes)];
    } else {
      return NextResponse.json({ error: "Attach a PDF, Word (.docx) or text file." }, { status: 415 });
    }

    const joined =
      pages.length > 1 ? pages.map((p, i) => `--- Page ${i + 1} ---\n${p.trim()}`).join("\n\n") : (pages[0] ?? "").trim();
    if (!joined.replace(/--- Page \d+ ---/g, "").trim()) {
      return NextResponse.json({ error: "No readable text found. Scanned PDFs without a text layer aren't supported yet." }, { status: 422 });
    }

    const truncated = joined.length > DOCUMENT_TEXT_LIMIT;
    const doc: AgentDocument = {
      id: crypto.randomUUID(),
      name,
      pages: pages.length,
      text: truncated ? joined.slice(0, DOCUMENT_TEXT_LIMIT) : joined,
      truncated,
    };
    return NextResponse.json(doc);
  } catch (err) {
    console.error("Could not read document", err);
    return NextResponse.json({ error: "Couldn't read that document. It may be encrypted or damaged." }, { status: 422 });
  }
}
