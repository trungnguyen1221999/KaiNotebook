import { Mail } from "lucide-react";

const EMAIL = "trungnguyen1221999@gmail.com";
const GITHUB = "https://github.com/trungnguyen1221999";

const link = "font-semibold underline underline-offset-4 outline-none hover:no-underline focus-visible:no-underline";

/** How many times the line is repeated, so the strip is longer than twice a wide screen and the loop never shows a gap. */
const COPIES = 8;

function Line() {
  return (
    <div className="flex shrink-0 items-center gap-x-8 pr-8 whitespace-nowrap">
      <span className="font-medium">Copyright by Kai Nguyen</span>
      <span aria-hidden>•</span>
      <a href={`mailto:${EMAIL}`} className={`inline-flex items-center gap-2 ${link}`}>
        <Mail className="size-4" aria-hidden />
        Contact: {EMAIL}
      </a>
      <span aria-hidden>•</span>
      <a href={GITHUB} target="_blank" rel="noopener noreferrer" className={link}>
        GitHub: trungnguyen1221999
      </a>
      <span aria-hidden>•</span>
    </div>
  );
}

/**
 * One thin gold line above every page, with the author's name and contacts running across it. Its height is `--site-bar-h`
 * (see globals.css), which the full-screen pages subtract so they still fit the window. It pauses when the pointer is over it, and
 * stands still for people who asked for less motion.
 */
export function SiteBar() {
  return (
    <div className="flex h-(--site-bar-h) items-center overflow-hidden bg-brand text-base text-brand-foreground">
      <div className="flex w-max motion-safe:animate-[landing-marquee_45s_linear_infinite] motion-safe:hover:[animation-play-state:paused]">
        {Array.from({ length: COPIES }, (_, i) => (
          <div key={i} aria-hidden={i > 0 || undefined} className="flex">
            <Line />
          </div>
        ))}
      </div>
    </div>
  );
}
