"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Globe02Icon, LinkSquare02Icon, PlayIcon, Refresh01Icon } from "@hugeicons/core-free-icons";

import { useWorkspace } from "@/components/workspace/workspace-context";
import type { ElementOf, LinkPreview } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/**
 * A link card. Pages show their Open Graph preview, YouTube / Vimeo / Loom
 * links play inline, and direct image or video links show the media itself.
 */
export function LinkBody({ el, selected }: { el: ElementOf<"link">; selected: boolean }) {
  const { url, preview, status } = el.data;

  if (status === "loading") return <LoadingCard url={url} />;
  if (!preview) return <PlainCard id={el.id} url={url} failed={status === "error"} />;
  if (preview.kind === "video") return <VideoCard preview={preview} selected={selected} />;
  if (preview.kind === "image" && preview.image) return <ImageCard preview={preview} />;
  return <PageCard preview={preview} />;
}

const card = "overflow-hidden rounded-xl border bg-background text-foreground shadow-sm";

function Footer({ preview, className }: { preview: LinkPreview; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2 px-3 py-2", className)}>
      <Favicon src={preview.favicon} />
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{preview.siteName || host(preview.url)}</span>
      <OpenButton url={preview.url} />
    </div>
  );
}

function Favicon({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <HugeiconsIcon icon={Globe02Icon} size={14} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- third-party favicon
    <img src={src} alt="" width={14} height={14} referrerPolicy="no-referrer" draggable={false} onError={() => setFailed(true)} className="size-3.5 shrink-0 rounded-[3px]" />
  );
}

function OpenButton({ url }: { url: string }) {
  return (
    <a
      data-interactive
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      draggable={false}
      aria-label="Open link in a new tab"
      title="Open link"
      className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <HugeiconsIcon icon={LinkSquare02Icon} size={15} strokeWidth={1.75} />
    </a>
  );
}

function Thumb({ src, className, children }: { src?: string; className?: string; children?: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {src && !failed && (
        // eslint-disable-next-line @next/next/no-img-element -- third-party preview image
        <img src={src} alt="" referrerPolicy="no-referrer" draggable={false} onError={() => setFailed(true)} className="size-full object-cover" />
      )}
      {children}
    </div>
  );
}

function PageCard({ preview }: { preview: LinkPreview }) {
  return (
    <div className={card}>
      {preview.image && <Thumb src={preview.image} className="aspect-[1.91/1] border-b" />}
      <div className="space-y-1 px-3 pt-2.5">
        <p className="line-clamp-2 text-[15px] leading-snug font-semibold">{preview.title || host(preview.url)}</p>
        {preview.description && <p className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{preview.description}</p>}
      </div>
      <Footer preview={preview} />
    </div>
  );
}

function ImageCard({ preview }: { preview: LinkPreview }) {
  return (
    <div className={card}>
      <Thumb src={preview.image} className="max-h-[480px] min-h-24 border-b [&_img]:h-auto [&_img]:max-h-[480px] [&_img]:object-contain" />
      <Footer preview={preview} />
    </div>
  );
}

function VideoCard({ preview, selected }: { preview: LinkPreview; selected: boolean }) {
  const [playing, setPlaying] = useState(false);

  return (
    <div className={card}>
      <div className="relative aspect-video border-b bg-black">
        {playing && preview.embed === "iframe" && preview.embedUrl ? (
          <iframe
            src={preview.embedUrl}
            title={preview.title ?? "Video"}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            // While selected, let pointer events reach the page so the card can be dragged.
            className={cn("absolute inset-0 size-full", selected && "pointer-events-none")}
          />
        ) : preview.embed === "video" && preview.embedUrl ? (
          <video data-interactive src={preview.embedUrl} controls preload="metadata" playsInline className="absolute inset-0 size-full" />
        ) : (
          <Thumb src={preview.image} className="absolute inset-0 bg-zinc-900">
            <button
              type="button"
              data-interactive
              onClick={() => setPlaying(true)}
              aria-label={`Play ${preview.title ?? "video"}`}
              className="group absolute inset-0 flex items-center justify-center bg-black/10 transition-colors outline-none hover:bg-black/25 focus-visible:bg-black/25"
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-white/95 text-zinc-900 shadow-lg transition-transform group-hover:scale-105">
                <HugeiconsIcon icon={PlayIcon} size={24} strokeWidth={2} className="translate-x-0.5" />
              </span>
            </button>
          </Thumb>
        )}
      </div>
      {preview.title && (
        <div className="space-y-0.5 px-3 pt-2.5">
          <p className="line-clamp-2 text-[15px] leading-snug font-semibold">{preview.title}</p>
          {preview.description && <p className="truncate text-[13px] text-muted-foreground">{preview.description}</p>}
        </div>
      )}
      <Footer preview={preview} />
    </div>
  );
}

function LoadingCard({ url }: { url: string }) {
  return (
    <div className={cn(card, "animate-pulse")}>
      <div className="aspect-[2.6/1] bg-muted" />
      <div className="space-y-2 p-3">
        <div className="h-3.5 w-3/4 rounded bg-muted" />
        <div className="h-3 w-1/2 rounded bg-muted" />
        <p className="truncate pt-1 text-xs text-muted-foreground">{host(url)}</p>
      </div>
    </div>
  );
}

function PlainCard({ id, url, failed }: { id: string; url: string; failed: boolean }) {
  const ws = useWorkspace();
  return (
    <div className={cn(card, "flex items-center gap-3 p-3")}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <HugeiconsIcon icon={Globe02Icon} size={20} strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{host(url)}</p>
        <p className="truncate text-xs text-muted-foreground">{failed ? "Preview unavailable" : url}</p>
      </div>
      {failed && (
        <button
          type="button"
          data-interactive
          onClick={() => ws.refreshLink(id)}
          aria-label="Retry preview"
          title="Retry preview"
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <HugeiconsIcon icon={Refresh01Icon} size={15} strokeWidth={1.75} />
        </button>
      )}
      <OpenButton url={url} />
    </div>
  );
}
