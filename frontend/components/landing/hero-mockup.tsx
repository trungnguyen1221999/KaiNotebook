import type { CSSProperties } from "react";
import { CalendarClock, Check, Cloud, Mic, Send, Share2, Sparkles } from "lucide-react";

import { CustomTemplatePreview } from "@/components/templates/custom-template-preview";
import type { CustomTemplate } from "@/lib/notebooks/templates";
import { BrandIcon } from "@/components/ui/brand-icon";
import { cn } from "@/lib/utils";

/*
 * A static, animated picture of the workspace: the agent sketching a page about the dependency rule.
 * The page is a 4:3 container; strokes live in a 400×300 SVG and text is placed
 * in percentages of the same box, sized with container units so it scales as one.
 */

const reveal = "motion-safe:animate-[agent-reveal_0.7s_ease-out_both]";
const draw = "motion-safe:animate-[ink-draw_1.1s_ease-out_both]";
const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/** A hand-drawn rectangle: each side bows slightly. */
function wobbleBox(x: number, y: number, w: number, h: number) {
  const r = x + w;
  const b = y + h;
  return `M${x} ${y + 1} Q${x + w / 2} ${y - 2} ${r} ${y} Q${r + 2} ${y + h / 2} ${r - 1} ${b} Q${x + w / 2} ${b + 2} ${x + 1} ${b - 1} Q${x - 2} ${y + h / 2} ${x} ${y + 1}`;
}

/** Place an HTML box using the page's 400×300 coordinates. */
const at = (x: number, y: number, w?: number, h?: number): CSSProperties => ({
  left: `${(x / 400) * 100}%`,
  top: `${(y / 300) * 100}%`,
  width: w === undefined ? undefined : `${(w / 400) * 100}%`,
  height: h === undefined ? undefined : `${(h / 300) * 100}%`,
});

/** The four layers, outermost first: each one depends on the next. */
const BOX_W = 74;
const BOXES = [
  { x: 20, icon: "🌐", label: "API", tone: "text-amber-500" },
  { x: 115, icon: "🔌", label: "Infrastructure", tone: "text-sky-600 dark:text-sky-400" },
  { x: 210, icon: "⚙️", label: "Application", tone: "text-emerald-600 dark:text-emerald-400" },
  { x: 305, icon: "🧠", label: "Domain", tone: "text-violet-600 dark:text-violet-400" },
];

/** The layers as rings, drawn in the corner: the domain in the middle, everything else around it. */
const RINGS = [
  { r: 9, tone: "text-emerald-500" },
  { r: 19, tone: "text-amber-400" },
  { r: 29, tone: "text-sky-500" },
];

function NotebookPage() {
  return (
    <div className="@container relative mx-auto aspect-4/3 w-full max-w-2xl overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-black/5 dark:bg-card dark:ring-white/10">
      {/* Dotted paper */}
      <div
        aria-hidden
        className="absolute inset-0 [background-image:radial-gradient(rgb(161_161_170/0.45)_1px,transparent_1.2px)] [background-size:4.5cqw_4.5cqw] dark:[background-image:radial-gradient(rgb(113_113_122/0.45)_1px,transparent_1.2px)]"
      />

      {/* Strokes */}
      <svg viewBox="0 0 400 300" aria-hidden className="absolute inset-0 size-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* The layers as rings */}
        {RINGS.map(({ r, tone }, i) => (
          <path
            key={r}
            d={`M${345 - r} 45 a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`}
            className={cn(tone, draw)}
            stroke="currentColor"
            strokeWidth={2}
            pathLength={1}
            strokeDasharray={1}
            style={delay(300 + i * 300)}
          />
        ))}
        {/* Title underline */}
        <path
          d="M24 62 C 70 57, 120 66, 168 59 S 220 60, 232 58"
          className={cn("text-brand-accent", draw)}
          stroke="currentColor"
          strokeWidth={2}
          pathLength={1}
          strokeDasharray={1}
          style={delay(900)}
        />

        {/* Flow boxes and arrows */}
        {BOXES.map((box, i) => (
          <path
            key={box.x}
            d={wobbleBox(box.x, 100, BOX_W, 44)}
            className={cn(box.tone, draw)}
            stroke="currentColor"
            strokeWidth={1.8}
            pathLength={1}
            strokeDasharray={1}
            style={delay(1200 + i * 400)}
          />
        ))}
        {[96, 191, 286].map((x, i) => (
          <g key={x} className="text-zinc-700 dark:text-zinc-300" stroke="currentColor" strokeWidth={1.8}>
            <path d={`M${x} 123 Q${x + 8} 119 ${x + 17} 122`} pathLength={1} strokeDasharray={1} className={draw} style={delay(1500 + i * 400)} />
            <path d={`M${x + 11} 117 L${x + 18} 122 L${x + 10} 127`} pathLength={1} strokeDasharray={1} className={draw} style={delay(1700 + i * 400)} />
          </g>
        ))}

        {/* Squiggle under "Key points" */}
        <path
          d="M24 192 q6 -4 12 0 t12 0 t12 0 t12 0 t12 0"
          className={cn("text-sky-500", draw)}
          stroke="currentColor"
          strokeWidth={1.6}
          pathLength={1}
          strokeDasharray={1}
          style={delay(2700)}
        />
      </svg>

      {/* Title */}
      <div className={cn("absolute font-hand leading-none", reveal)} style={{ ...at(24, 18), ...delay(100) }}>
        <p className="text-[7.5cqw] font-bold text-zinc-900 dark:text-zinc-50">
          <span className="marker-mark marker-yellow">Dependency Rule</span>
        </p>
      </div>
      <p className={cn("absolute font-hand text-[3.6cqw] leading-none text-zinc-500", reveal)} style={{ ...at(26, 70), ...delay(1000) }}>
        keep business rules free of frameworks
      </p>

      {/* Flow labels */}
      {BOXES.map((box, i) => (
        <div
          key={box.x}
          className={cn("absolute flex flex-col items-center justify-center text-center font-print text-[2.5cqw] leading-tight text-zinc-800 dark:text-zinc-100", reveal)}
          style={{ ...at(box.x, 100, BOX_W, 44), ...delay(1400 + i * 400) }}
        >
          <span className="text-[3.2cqw] leading-none">{box.icon}</span>
          {box.label}
        </div>
      ))}

      {/* Key points */}
      <div className={cn("absolute font-hand text-zinc-800 dark:text-zinc-100", reveal)} style={{ ...at(24, 166, 200), ...delay(2500) }}>
        <p className="text-[4.6cqw] leading-none font-bold">Key points</p>
      </div>
      <ul className="absolute space-y-[1.2cqw] font-hand text-[3.8cqw] leading-none text-zinc-700 dark:text-zinc-200" style={at(28, 202, 210)}>
        {[
          <>dependencies point <span className="text-emerald-600 dark:text-emerald-400">inward</span></>,
          <>the domain knows no framework</>,
          <>swap the <span className="marker-mark marker-pink">database</span> freely 🔌</>,
        ].map((item, i) => (
          <li key={i} className={reveal} style={delay(2900 + i * 250)}>
            <span className="text-brand-accent">•</span> {item}
          </li>
        ))}
      </ul>

      {/* Recap sticky */}
      <div
        className={cn(
          "absolute rotate-2 rounded-[1cqw] bg-amber-200 p-[2.4cqw] font-print text-amber-950 shadow-[0_1.5cqw_3cqw_-1cqw_rgb(0_0_0/0.25)] dark:bg-amber-300",
          reveal,
        )}
        style={{ ...at(258, 172, 120, 104), ...delay(3900) }}
      >
        <p className="text-[3.2cqw] leading-tight font-semibold">Recap ✏️</p>
        <p className="mt-[1cqw] text-[2.4cqw] leading-snug whitespace-nowrap">
          inner declares:
          <br />
          <span className="font-mono text-[2.2cqw]">interface IRepo</span>
          <br />
          outer implements:
          <br />
          <span className="font-mono text-[2.2cqw]">EfRepo : IRepo</span>
        </p>
      </div>

      {/* Agent cursor */}
      <div
        className={cn("absolute flex items-center gap-[1cqw] rounded-full bg-brand px-[2cqw] py-[0.8cqw] text-[2.4cqw] font-medium text-brand-foreground shadow-lg", reveal)}
        style={{ ...at(196, 152), ...delay(2200) }}
      >
        <span className="size-[1.4cqw] animate-pulse rounded-full bg-brand-foreground" />
        Agent
      </div>
    </div>
  );
}

const STEPS = ["Read the page and template", "Planned a 3-part layout", "Drew the layer diagram", "Wrote key points", "Added a recap sticky"];

function AgentPanel() {
  return (
    <aside className="hidden flex-col border-l bg-background md:flex">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <BrandIcon className="size-6 rounded-md">
          <Sparkles className="size-3.5" />
        </BrandIcon>
        <span className="text-sm font-medium">Notebook agent</span>
        <span className="ml-auto rounded-full bg-emerald-500/10 px-2 text-[11px] leading-5 font-medium text-emerald-700 dark:text-emerald-400">Online</span>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 text-sm">
        <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3 py-2 text-primary-foreground">
          Explain the dependency rule on one page
        </p>

        <div className="rounded-xl border bg-muted/40 p-3">
          <ul className="space-y-2">
            {STEPS.map((step, i) => (
              <li key={step} className={cn("flex items-center gap-2 text-xs text-muted-foreground", reveal)} style={delay(600 + i * 750)}>
                <span className="flex size-4 items-center justify-center rounded-full bg-brand-accent/15 text-brand-accent">
                  <Check className="size-2.5" strokeWidth={3} />
                </span>
                {step}
              </li>
            ))}
          </ul>
        </div>

        <p className={cn("max-w-[92%] leading-relaxed text-muted-foreground", reveal)} style={delay(4300)}>
          Done! Every stroke, label and sticky is a real element — drag, recolor or ask me to revise.
        </p>

        <div className="mt-auto flex items-center gap-2 rounded-xl border bg-background px-3 py-2 shadow-xs">
          <span className="flex-1 truncate text-muted-foreground">Ask the agent…</span>
          <Mic className="size-4 text-muted-foreground" />
          <BrandIcon className="size-7 rounded-lg">
            <Send className="size-3.5" />
          </BrandIcon>
        </div>
      </div>
    </aside>
  );
}

export function HeroMockup({ templates }: { templates: CustomTemplate[] }) {
  // The page thumbnails down the side: a few of the templates the app started with, as the backend has them.
  const thumbnails = (["tech-notes", "project-plan", "grid", "research"] as const).map((key) => templates.find((t) => t.builtInKey === key));
  return (
    <div className="relative mx-auto max-w-6xl">
      <div className="overflow-hidden rounded-2xl border bg-card shadow-2xl shadow-brand/10 ring-1 ring-black/5 dark:ring-white/10">
        {/* Window bar */}
        <div className="flex items-center gap-3 border-b bg-muted/40 px-4 py-2.5">
          <div aria-hidden className="flex gap-1.5">
            <span className="size-3 rounded-full bg-rose-400/80" />
            <span className="size-3 rounded-full bg-amber-400/80" />
            <span className="size-3 rounded-full bg-emerald-400/80" />
          </div>
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span aria-hidden>🏛️</span>
            <span className="truncate font-medium">Clean Architecture with ASP.NET</span>
            <span className="hidden text-muted-foreground sm:inline">· Page 3 of 10</span>
          </div>
          <span className="flex-1" />
          <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
            <Cloud className="size-3.5" />
            Saved
          </span>
          <span className="flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">
            <Share2 className="size-3" />
            Share
          </span>
        </div>

        <div className="grid md:grid-cols-[1fr_290px] lg:grid-cols-[92px_1fr_310px]">
          {/* Page thumbnails */}
          <div className="hidden flex-col gap-3 border-r bg-muted/20 p-3 lg:flex">
            {thumbnails.map((t, i) => (
              <div key={i} className="space-y-1">
                {t ? <CustomTemplatePreview spec={t.spec} className={cn(i === 2 && "ring-2 ring-brand-accent")} /> : <div className="aspect-[3/4] rounded-lg bg-background ring-1 ring-black/5 dark:ring-white/10" />}
                <p className={cn("text-center text-[10px] tabular-nums", i === 2 ? "font-medium text-foreground" : "text-muted-foreground")}>{i + 1}</p>
              </div>
            ))}
          </div>

          {/* Canvas */}
          <div className="bg-muted/30 p-3 sm:p-8">
            <NotebookPage />
          </div>

          <AgentPanel />
        </div>
      </div>

      {/* Floating cards */}
      <div className="absolute -bottom-10 -left-14 hidden w-56 rounded-2xl border bg-card/90 p-3.5 shadow-xl backdrop-blur xl:block motion-safe:animate-[landing-float_7s_ease-in-out_infinite]">
        <div className="flex items-center gap-2 text-xs font-medium">
          <span className="flex size-6 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400">
            <Mic className="size-3.5" />
          </span>
          Voice note
          <span className="ml-auto text-muted-foreground tabular-nums">0:42</span>
        </div>
        <div aria-hidden className="mt-3 flex h-8 items-center gap-0.75">
          {[4, 7, 5, 9, 6, 10, 8, 5, 9, 7, 4, 8, 6, 9, 5, 7, 3, 6, 8, 5].map((h, i) => (
            <span
              key={i}
              className="w-1 origin-center rounded-full bg-brand motion-safe:animate-[landing-wave_1.2s_ease-in-out_infinite]"
              style={{ height: `${h * 10}%`, animationDelay: `${i * 70}ms` }}
            />
          ))}
        </div>
        <p className="mt-2 font-hand text-lg leading-tight text-muted-foreground">“…the domain should never import EF Core”</p>
      </div>

      <div className="absolute -right-12 bottom-20 hidden w-56 rounded-2xl border bg-card/90 p-3.5 shadow-xl backdrop-blur xl:block motion-safe:animate-[landing-float_8s_ease-in-out_infinite] [animation-delay:1.5s]">
        <div className="flex items-center gap-2 text-xs font-medium">
          <span className="flex size-6 items-center justify-center rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <CalendarClock className="size-3.5" />
          </span>
          Scheduled task
        </div>
        <p className="mt-2 text-sm font-medium">Morning .NET news</p>
        <p className="text-xs text-muted-foreground">Weekdays at 8:00 · next run in 9h</p>
        <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Last run added 2 pages
        </div>
      </div>
    </div>
  );
}
