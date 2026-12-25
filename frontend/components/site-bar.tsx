import { Mail } from "lucide-react";

const EMAIL = "trungnguyen1221999@gmail.com";
const GITHUB = "https://github.com/trungnguyen1221999";

const link = "font-medium text-foreground underline-offset-4 hover:underline focus-visible:underline outline-none";

/**
 * One thin line above every page: who made the app and how to reach them. Its height is `--site-bar-h` (see globals.css), which
 * the full-screen pages subtract so they still fit the window.
 */
export function SiteBar() {
  return (
    <div className="flex h-(--site-bar-h) items-center justify-center gap-x-3 overflow-hidden border-b bg-muted px-3 text-xs whitespace-nowrap text-muted-foreground">
      <span>
        <span className="max-sm:hidden">Copyright by </span>
        <span className="sm:hidden">© </span>
        Kai Nguyen
      </span>
      <span aria-hidden>·</span>
      <a href={`mailto:${EMAIL}`} className={`inline-flex items-center gap-1 ${link}`}>
        <Mail className="size-3 max-sm:hidden" aria-hidden />
        <span className="max-sm:hidden">Contact: {EMAIL}</span>
        <span className="sm:hidden">Contact</span>
      </a>
      <span aria-hidden>·</span>
      <a href={GITHUB} target="_blank" rel="noopener noreferrer" className={link}>
        GitHub<span className="max-sm:hidden">: trungnguyen1221999</span>
      </a>
    </div>
  );
}
