"use server";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { requireUser } from "@/lib/auth/session";
import type { LinkPreview } from "@/lib/notebooks/elements";

/**
 * Builds a preview card for a pasted link: page metadata (Open Graph), an
 * embeddable player for YouTube / Vimeo / Loom, or the image or video itself
 * for direct media links.
 *
 * The server fetches user-supplied URLs, so every hop is checked to resolve to
 * a public address (no localhost, private ranges or cloud metadata endpoints).
 */

const MAX_HTML = 512 * 1024;
const TIMEOUT = 6000;
const UA = "Mozilla/5.0 (compatible; AgenticNotebookBot/1.0; +link-preview)";

type Result = { ok: true; preview: LinkPreview } | { ok: false; error: string };

export async function fetchLinkPreview(rawUrl: string): Promise<Result> {
  await requireUser();

  const url = normalizeUrl(rawUrl);
  if (!url) return { ok: false, error: "Enter a valid http(s) link." };

  const video = videoEmbed(url);
  if (video) {
    const meta = await oembed(video.oembed).catch(() => null);
    return {
      ok: true,
      preview: {
        url: url.href,
        kind: "video",
        embed: "iframe",
        embedUrl: video.embedUrl,
        siteName: video.site,
        title: meta?.title,
        image: meta?.thumbnail_url ?? video.thumbnail,
        description: meta?.author_name,
        favicon: `https://www.google.com/s2/favicons?domain=${url.hostname}&sz=64`,
      },
    };
  }

  try {
    const res = await safeFetch(url);
    const finalUrl = new URL(res.url || url.href);
    const type = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
    const base = { url: finalUrl.href, siteName: finalUrl.hostname.replace(/^www\./, "") };

    if (type.startsWith("image/")) {
      await res.body?.cancel();
      return { ok: true, preview: { ...base, kind: "image", image: finalUrl.href, title: fileName(finalUrl) } };
    }
    if (type.startsWith("video/")) {
      await res.body?.cancel();
      return { ok: true, preview: { ...base, kind: "video", embed: "video", embedUrl: finalUrl.href, title: fileName(finalUrl) } };
    }
    if (!type.includes("html")) {
      await res.body?.cancel();
      return { ok: true, preview: { ...base, kind: "page", title: fileName(finalUrl) || base.siteName } };
    }

    const html = await readText(res, MAX_HTML);
    return { ok: true, preview: parseHtml(html, finalUrl) };
  } catch (err) {
    console.warn("Link preview failed", url.href, (err as Error).message);
    // Still a usable link card, just without metadata.
    return { ok: true, preview: { url: url.href, kind: "page", siteName: url.hostname.replace(/^www\./, "") } };
  }
}

/* --------------------------------- Embeds -------------------------------- */

function videoEmbed(url: URL) {
  const host = url.hostname.replace(/^(www|m)\./, "");
  let id: string | null = null;

  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1] ?? null;
  } else if (host === "youtu.be") {
    id = url.pathname.slice(1).split("/")[0] || null;
  }
  if (id && /^[\w-]{6,20}$/.test(id)) {
    const start = Number.parseInt(url.searchParams.get("t") ?? "", 10);
    return {
      site: "YouTube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1${start > 0 ? `&start=${start}` : ""}`,
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      oembed: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`,
    };
  }

  const vimeo = host === "vimeo.com" ? url.pathname.match(/^\/(\d+)/)?.[1] : host === "player.vimeo.com" ? url.pathname.match(/^\/video\/(\d+)/)?.[1] : null;
  if (vimeo) {
    return {
      site: "Vimeo",
      embedUrl: `https://player.vimeo.com/video/${vimeo}?autoplay=1`,
      thumbnail: undefined,
      oembed: `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${vimeo}`)}`,
    };
  }

  const loom = host === "loom.com" ? url.pathname.match(/^\/(?:share|embed)\/([0-9a-f]{20,})/)?.[1] : null;
  if (loom) {
    return {
      site: "Loom",
      embedUrl: `https://www.loom.com/embed/${loom}?autoplay=1`,
      thumbnail: undefined,
      oembed: `https://www.loom.com/v1/oembed?url=${encodeURIComponent(`https://www.loom.com/share/${loom}`)}`,
    };
  }
  return null;
}

async function oembed(endpoint: string) {
  const res = await fetch(endpoint, { signal: AbortSignal.timeout(TIMEOUT), headers: { "user-agent": UA } });
  if (!res.ok) return null;
  const json = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
  return {
    title: typeof json.title === "string" ? json.title.slice(0, 300) : undefined,
    author_name: typeof json.author_name === "string" ? json.author_name.slice(0, 120) : undefined,
    thumbnail_url: typeof json.thumbnail_url === "string" && json.thumbnail_url.startsWith("https://") ? json.thumbnail_url : undefined,
  };
}

/* ---------------------------------- HTML --------------------------------- */

function parseHtml(html: string, pageUrl: URL): LinkPreview {
  const head = html.slice(0, html.search(/<\/head>/i) + 1 || html.length);
  const metas = new Map<string, string>();
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = attributes(tag);
    const key = (attrs.property ?? attrs.name ?? attrs.itemprop)?.toLowerCase();
    if (key && attrs.content && !metas.has(key)) metas.set(key, decode(attrs.content));
  }
  const meta = (...keys: string[]) => keys.map((k) => metas.get(k)).find((v) => v?.trim())?.trim();

  let favicon: string | undefined;
  for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
    const attrs = attributes(tag);
    if (/\bicon\b/i.test(attrs.rel ?? "") && attrs.href) {
      favicon = absolute(decode(attrs.href), pageUrl);
      if (/apple-touch/i.test(attrs.rel ?? "")) break;
    }
  }

  const title = meta("og:title", "twitter:title") ?? decode(head.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").trim();
  const ogVideo = meta("og:video:secure_url", "og:video:url", "og:video");
  const videoType = meta("og:video:type");
  const directVideo = ogVideo && /^video\//.test(videoType ?? "") ? absolute(ogVideo, pageUrl) : undefined;

  return {
    url: pageUrl.href,
    kind: directVideo ? "video" : "page",
    embed: directVideo ? "video" : undefined,
    embedUrl: directVideo,
    title: title?.slice(0, 300) || undefined,
    description: meta("og:description", "twitter:description", "description")?.slice(0, 500),
    siteName: meta("og:site_name", "application-name") ?? pageUrl.hostname.replace(/^www\./, ""),
    image: absolute(meta("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"), pageUrl),
    favicon: favicon ?? `https://www.google.com/s2/favicons?domain=${pageUrl.hostname}&sz=64`,
  };
}

function attributes(tag: string) {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Only http(s) URLs make it into a preview, so nothing like `javascript:` reaches an <img> or <a>. */
function absolute(value: string | undefined, base: URL) {
  if (!value) return undefined;
  try {
    const u = new URL(value, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

function fileName(url: URL) {
  return decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "") || undefined;
}

/* ---------------------------------- Fetch -------------------------------- */

function normalizeUrl(raw: string) {
  const text = raw.trim();
  if (!text || text.length > 2048) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".") && !isIP(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

/** fetch() that refuses non-public addresses and re-checks every redirect. */
async function safeFetch(start: URL) {
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*;q=0.8", "accept-language": "en" },
    });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      url = new URL(location, url);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Unsupported redirect");
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    Object.defineProperty(res, "url", { value: url.href });
    return res;
  }
  throw new Error("Too many redirects");
}

async function assertPublic(url: URL) {
  if (url.port && url.port !== "80" && url.port !== "443") throw new Error("Port not allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new Error("Host not allowed");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => isPrivate(a.address))) throw new Error("Address not allowed");
}

function isPrivate(ip: string): boolean {
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivate(mapped[1]);

  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || /^ff/.test(v6) || v6.startsWith("64:ff9b:");
}

async function readText(res: Response, limit: number) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    // Metadata lives in <head>; stop once it has been read.
    if (size > 16_384 && new TextDecoder().decode(value).toLowerCase().includes("</head>")) break;
  }
  await reader.cancel().catch(() => {});
  const buf = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    buf.set(c.subarray(0, Math.min(c.byteLength, size - at)), at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(buf);
}
