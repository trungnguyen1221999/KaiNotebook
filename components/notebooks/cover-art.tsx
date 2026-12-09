import { coverClass, coverPatternStyle } from "@/lib/notebooks/covers";
import { cn } from "@/lib/utils";

type CoverArtProps = {
  /** Preset cover key. Ignored when `imageUrl` is set. */
  cover: string;
  /** A custom cover image (presigned URL or local object URL). */
  imageUrl?: string | null;
  /** Hide the spine/paper details for very small swatches. */
  minimal?: boolean;
  className?: string;
  children?: React.ReactNode;
};

/** A notebook cover: preset gradient + pattern, or a custom image, with book details. */
export function CoverArt({ cover, imageUrl, minimal, className, children }: CoverArtProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-l-md rounded-r-2xl bg-gradient-to-br",
        !imageUrl && coverClass(cover),
        imageUrl && "bg-muted",
        className,
      )}
    >
      {imageUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- presigned/blob URLs can't go through next/image */}
          <img src={imageUrl} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />
        </>
      ) : (
        <div aria-hidden className="absolute inset-0" style={coverPatternStyle(cover)} />
      )}

      {!minimal && (
        <>
          {/* Spine */}
          <div aria-hidden className="absolute inset-y-0 left-0 w-[6%] min-w-1.5 bg-gradient-to-r from-black/25 to-transparent" />
          <div aria-hidden className="absolute inset-y-0 left-[6%] w-px bg-white/20" />
          {/* Paper edge */}
          <div aria-hidden className="absolute inset-y-2 right-0 w-1 rounded-l-sm bg-white/30" />
        </>
      )}
      {/* Sheen */}
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_80%_10%,rgb(255_255_255/0.35),transparent_55%)]"
      />

      {children}
    </div>
  );
}
