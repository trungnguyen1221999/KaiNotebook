import "server-only";

import type { ChatCompletionContentPart } from "openai/resources/chat/completions";

import type { SelectionContent } from "@/lib/agent/protocol";

/** A user message with the content they selected on the page: text alone, or text and images. */
export function withSelection(content: string, selection?: SelectionContent): string | ChatCompletionContentPart[] {
  if (!selection) return content;
  const note = selection.images.length ? `\n(${selection.images.length} image${selection.images.length === 1 ? "" : "s"} of the selection attached.)` : "";
  const text = `<selection>\n${selection.text}${note}\n</selection>\n\n${content}`;
  if (!selection.images.length) return text;
  return [
    { type: "text", text },
    ...selection.images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
  ];
}
