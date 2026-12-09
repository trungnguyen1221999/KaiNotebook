import type { LucideIcon } from "lucide-react";
import {
  CalendarClock,
  Check,
  Code2,
  Database,
  FileDown,
  Globe,
  ImageIcon,
  Link2,
  Mic,
  PenLine,
  Search,
  Shapes,
  Sigma,
  Sparkles,
  StickyNote,
  Table2,
} from "lucide-react";

import { BrandIcon } from "@/components/ui/brand-icon";
import { cn } from "@/lib/utils";

function Card({
  icon: Icon,
  title,
  body,
  className,
  children,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-3xl border bg-card p-6 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-brand/5",
        className,
      )}
    >
      <Icon className="size-6 text-brand-accent" />
      <h3 className="mt-4 text-lg font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-pretty text-muted-foreground">{body}</p>
      {children && <div className="mt-6 flex flex-1 flex-col justify-end">{children}</div>}
    </article>
  );
}

function AgentVisual() {
  return (
    <div className="grid gap-4 sm:grid-cols-[1.1fr_1fr]">
      <div className="relative rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 [background-image:linear-gradient(rgb(56_189_248/0.18)_1px,transparent_1px)] [background-size:100%_28px] [background-position:0_14px] dark:bg-card dark:ring-white/10">
        <p className="font-hand text-3xl leading-7 font-bold">
          <span className="marker-mark marker-green">The Water Cycle</span>
        </p>
        <ol className="mt-3 space-y-0 font-hand text-xl leading-7 text-zinc-700 dark:text-zinc-200">
          <li>
            1. <span className="text-sky-600 dark:text-sky-400">Evaporation</span> — sun heats the sea
          </li>
          <li>
            2. <span className="text-violet-600 dark:text-violet-400">Condensation</span> → clouds ☁️
          </li>
          <li>
            3. <span className="marker-mark marker-blue">Precipitation</span> 🌧️
          </li>
        </ol>
      </div>
      <div className="flex flex-col gap-2 text-sm">
        {[
          "Explain the water cycle as a sketchnote",
          "Summarize this PDF into study notes",
          "Make a weekly plan from my to-dos",
        ].map((prompt, i) => (
          <div
            key={prompt}
            className={cn(
              "flex items-center gap-2 rounded-xl border px-3 py-2.5",
              i === 0 ? "border-brand-accent/40 bg-brand-accent/5 text-foreground" : "bg-background text-muted-foreground",
            )}
          >
            <Sparkles className={cn("size-3.5 shrink-0", i === 0 ? "text-brand-accent" : "text-muted-foreground/60")} />
            <span className="truncate">{prompt}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BrowserVisual() {
  return (
    <div className="overflow-hidden rounded-2xl border bg-background text-xs">
      <div className="flex items-center gap-2 border-b bg-muted/50 px-3 py-2">
        <Search className="size-3 text-muted-foreground" />
        <span className="truncate text-muted-foreground">bing.com/search?q=best+study+techniques</span>
      </div>
      <ul className="space-y-2 p-3">
        {[
          { label: "Search for recent studies", done: true },
          { label: "Read 3 top sources", done: true },
          { label: "Write findings to page 4", done: false },
        ].map(({ label, done }) => (
          <li key={label} className="flex items-center gap-2">
            {done ? (
              <span className="flex size-4 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400">
                <Check className="size-2.5" strokeWidth={3} />
              </span>
            ) : (
              <span className="size-4 animate-spin rounded-full border-2 border-sky-500/25 border-t-sky-500" />
            )}
            <span className={done ? "text-muted-foreground" : "font-medium"}>{label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ScheduleVisual() {
  return (
    <ul className="space-y-2 text-xs">
      {[
        { name: "Morning AI trends", when: "Weekdays · 8:00", dot: "bg-emerald-500" },
        { name: "Weekly review page", when: "Sundays · 18:00", dot: "bg-sky-500" },
        { name: "Daily planner", when: "Every day · 6:30", dot: "bg-violet-500" },
      ].map(({ name, when, dot }) => (
        <li key={name} className="flex items-center gap-3 rounded-xl border bg-background px-3 py-2.5">
          <span className={cn("size-2 rounded-full", dot)} />
          <span className="font-medium">{name}</span>
          <span className="ml-auto text-muted-foreground tabular-nums">{when}</span>
        </li>
      ))}
    </ul>
  );
}

function VoiceVisual() {
  return (
    <div className="rounded-2xl border bg-background p-4">
      <div aria-hidden className="flex h-10 items-center justify-center gap-0.75">
        {[3, 6, 4, 8, 5, 9, 7, 10, 6, 8, 4, 9, 5, 7, 3, 6, 8, 4, 6, 3].map((h, i) => (
          <span
            key={i}
            className="w-1 rounded-full bg-linear-to-t from-rose-500 to-amber-400 motion-safe:animate-[landing-wave_1.3s_ease-in-out_infinite]"
            style={{ height: `${h * 10}%`, animationDelay: `${i * 60}ms` }}
          />
        ))}
      </div>
      <p className="mt-3 font-hand text-xl leading-tight text-muted-foreground">“…remind me to email the lab results”</p>
    </div>
  );
}

const ELEMENTS: { icon: LucideIcon; label: string }[] = [
  { icon: PenLine, label: "Ink & pen" },
  { icon: StickyNote, label: "Sticky notes" },
  { icon: Shapes, label: "Shapes & arrows" },
  { icon: Table2, label: "Tables" },
  { icon: Code2, label: "Code blocks" },
  { icon: Sigma, label: "Equations" },
  { icon: Link2, label: "Link previews" },
  { icon: ImageIcon, label: "Images & files" },
];

function ElementsVisual() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {ELEMENTS.map(({ icon: Icon, label }) => (
        <div key={label} className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5 text-xs font-medium">
          <Icon className="size-4 text-brand-accent" />
          {label}
        </div>
      ))}
    </div>
  );
}

function ExportVisual() {
  return (
    <div className="flex items-end gap-3">
      {[
        { ext: "PDF", tone: "from-rose-500 to-orange-400" },
        { ext: "PNG", tone: "from-sky-500 to-indigo-500" },
        { ext: "ZIP", tone: "from-amber-400 to-yellow-300" },
      ].map(({ ext, tone }, i) => (
        <div
          key={ext}
          className={cn(
            "relative flex h-20 w-16 items-end justify-center rounded-lg border bg-background pb-2 shadow-sm transition-transform duration-300",
            i === 0 && "-rotate-6 group-hover:-rotate-12",
            i === 2 && "rotate-6 group-hover:rotate-12",
          )}
        >
          <span className={cn("rounded bg-linear-to-r px-1.5 text-[10px] leading-4 font-bold text-white", tone)}>{ext}</span>
        </div>
      ))}
      <div className="ml-auto flex items-center gap-1.5 rounded-full border bg-background px-3 py-1.5 text-xs text-muted-foreground">
        <Link2 className="size-3" />
        /share/biology
      </div>
    </div>
  );
}

function BackendVisual() {
  return (
    <div className="flex items-center gap-3 rounded-2xl border bg-background p-4 text-xs">
      <BrandIcon className="size-9 rounded-xl">
        <Sparkles className="size-4" />
      </BrandIcon>
      <span aria-hidden className="h-px flex-1 bg-[repeating-linear-gradient(90deg,var(--border)_0_6px,transparent_6px_10px)]" />
      <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-1 font-medium text-emerald-700 dark:text-emerald-400">
        <span className="size-1.5 rounded-full bg-emerald-500" />
        Connected
      </span>
      <span aria-hidden className="h-px flex-1 bg-[repeating-linear-gradient(90deg,var(--border)_0_6px,transparent_6px_10px)]" />
      <span className="flex size-9 items-center justify-center rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
        <Database className="size-4" />
      </span>
    </div>
  );
}

export function FeatureGrid() {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card
        icon={Sparkles}
        title="An agent that doodles for you"
        body="Just ask, nicely or not. The agent plans a layout, then sketches handwritten notes, diagrams, highlights and stickies — real, editable stuff, not some flat picture you can't touch."
        className="lg:col-span-2"
      >
        <AgentVisual />
      </Card>

      <Card
        icon={Globe}
        title="It'll actually Google it for you"
        body="The agent opens a real browser, reads through a bunch of tabs so you don't have to, then writes up what it found straight into your notebook."
      >
        <BrowserVisual />
      </Card>

      <Card
        icon={CalendarClock}
        title="Set it and forget it"
        body="Tell it once — a morning briefing, a weekly recap — and it just keeps doing that. Forever. With a full history, so you can check its work."
      >
        <ScheduleVisual />
      </Card>

      <Card
        icon={Mic}
        title="Ramble at it, get tidy notes"
        body="Record a voice note, even mid-rant, and watch it turn into neat handwriting on the page, in whatever language you were ranting in."
      >
        <VoiceVisual />
      </Card>

      <Card
        icon={FileDown}
        title="Get your stuff out"
        body="Download a notebook as a print-ready PDF or crisp PNGs, or just send a link — no sign-up required for whoever's on the other end."
      >
        <ExportVisual />
      </Card>

      <Card
        icon={PenLine}
        title="Comes with the whole toolbox"
        body="Pens, highlighters, shapes, tables, code blocks that actually highlight syntax, equations that don't look like ransom notes, link previews, files — on pages that never run out."
        className="lg:col-span-2"
      >
        <ElementsVisual />
      </Card>

      <Card
        icon={Database}
        title="Or bring your own everything"
        body="Hook up your own CloudHike project and run your notebooks and AI on your own database and key — no limits, no asking us for permission."
      >
        <BackendVisual />
      </Card>
    </div>
  );
}
