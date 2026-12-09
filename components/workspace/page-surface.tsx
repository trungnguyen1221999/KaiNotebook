import type { CSSProperties } from "react";

import type { PageTemplate } from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

/**
 * Full-size page backgrounds for each template, drawn at a fixed 816×1056
 * (US Letter at 96 dpi, close to the 3:4 of the thumbnails). The workspace
 * scales the page with CSS zoom, so everything here uses plain pixel sizes.
 *
 * Guides read `--guide` / `--guide-strong`, set on the page root, so they
 * follow the theme.
 *
 * Writing areas carry `data-zone` (ids from `TEMPLATE_GUIDES`) so the
 * workspace can measure them and seat content on the paper:
 * - `data-rule`   guide pitch in px; ruled backgrounds start at the zone's top.
 * - `data-slot`   one row or cell inside a zone (its value is the slot key).
 * - `data-inset`  px to skip at the left for a printed marker or label.
 * - `data-top`    px to skip at the top for a printed label.
 * - `data-col`    a column of a printed table.
 * - `data-placeholder` a printed label hidden while an element fills it.
 */

export const PAGE_WIDTH = 816;
export const PAGE_HEIGHT = 1056;

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const LINE = 32;
const ruled = (gap = LINE): CSSProperties => ({
  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${gap - 1}px, var(--guide) ${gap - 1}px ${gap}px)`,
});

/* -------------------------------------------------------------------------- */
/* Primitives                                                                 */
/* -------------------------------------------------------------------------- */

function Label({ children, className, ...rest }: React.ComponentProps<"p">) {
  return (
    <p className={cn("text-[11px] font-semibold tracking-[0.14em] text-zinc-400 uppercase dark:text-zinc-500", className)} {...rest}>
      {children}
    </p>
  );
}

/** "Title ______  Date ______" header used by most structured templates. */
function Header({ title = "Title", meta = "Date", metaZone = "date" }: { title?: string; meta?: string; metaZone?: string }) {
  // Each field's writing line runs from under its label to the rule 12px
  // below the spacer (the header's pb-3), so its pitch is 24 + 12.
  return (
    <div className="flex items-end gap-8 border-b-2 border-(--guide-strong) pb-3">
      <div className="flex-1">
        <Label>{title}</Label>
        <div className="h-6" data-zone="title" data-rule={36} />
      </div>
      <div className="w-44">
        <Label>{meta}</Label>
        <div className="h-6" data-zone={metaZone} data-rule={36} />
      </div>
    </div>
  );
}

/** A labelled region filled with ruled lines. */
function RuledSection({
  label,
  zone,
  className,
  labelClassName,
}: {
  label: string;
  zone?: string;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <section className={cn("flex min-h-0 flex-col", className)}>
      <Label className={labelClassName}>{label}</Label>
      <div className="mt-1 flex-1" style={ruled()} data-zone={zone} data-rule={LINE} />
    </section>
  );
}

function Checkbox() {
  return <span className="size-4 shrink-0 rounded-[4px] border-[1.5px] border-(--guide-strong)" />;
}

/* -------------------------------------------------------------------------- */
/* Templates                                                                  */
/* -------------------------------------------------------------------------- */

const pad = "absolute inset-0 flex flex-col px-16 py-14";

const templates: Record<PageTemplate, () => React.ReactNode> = {
  blank: () => null,

  lined: () => (
    <div className="absolute inset-0">
      {/* Ruled area starts below a blank header band, like the thumbnail. */}
      <div className="absolute inset-x-0 top-24 bottom-0" style={ruled()} />
      <div className="absolute inset-y-0 left-24 w-px bg-rose-300/70 dark:bg-rose-400/30" />
      {/* Writing starts just right of the margin and stops a line short of the bottom edge. */}
      <div className="absolute top-24 right-12 bottom-8 left-[100px]" data-zone="page" data-rule={LINE} />
    </div>
  ),

  grid: () => (
    <div
      className="absolute inset-0"
      style={{
        backgroundImage:
          "linear-gradient(to right, var(--guide) 1px, transparent 1px), linear-gradient(to bottom, var(--guide) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
        backgroundPosition: "12px 12px",
      }}
    >
      <div className="absolute inset-9" data-zone="page" data-rule={24} />
    </div>
  ),

  dotted: () => (
    <div
      className="absolute inset-0"
      style={{
        backgroundImage: "radial-gradient(circle, var(--guide-strong) 1.2px, transparent 1.6px)",
        backgroundSize: "24px 24px",
        backgroundPosition: "12px 12px",
      }}
    >
      <div className="absolute inset-9" data-zone="page" data-rule={24} />
    </div>
  ),

  daily: () => (
    <div className={pad}>
      <Header title="Today" />
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-[1.35fr_1fr] gap-10">
        <section className="flex flex-col">
          <Label>Schedule</Label>
          <div className="mt-2 flex flex-1 flex-col" data-zone="schedule" data-inset={64} data-top={4}>
            {range(15).map((i) => (
              <div key={i} data-slot={i + 7} className="flex flex-1 items-start gap-4 border-b border-(--guide)">
                <span className="w-12 pt-1.5 text-right text-[11px] font-medium text-zinc-400 tabular-nums dark:text-zinc-500">
                  {((i + 6) % 12) + 1}
                  {i + 7 < 12 ? " am" : " pm"}
                </span>
              </div>
            ))}
          </div>
        </section>
        <div className="flex flex-col gap-8">
          <section>
            <Label>Top priorities</Label>
            <div className="mt-2 space-y-0" data-zone="priorities" data-inset={32}>
              {range(3).map((i) => (
                <div key={i} data-slot={i + 1} className="flex h-10 items-center gap-3 border-b border-(--guide)">
                  <span className="flex size-5 items-center justify-center rounded-full bg-brand-accent/10 text-[11px] font-semibold text-brand-accent">
                    {i + 1}
                  </span>
                </div>
              ))}
            </div>
          </section>
          <section>
            <Label>To-do</Label>
            <div className="mt-2" data-zone="todo" data-inset={28}>
              {range(8).map((i) => (
                <div key={i} data-slot={i + 1} className="flex h-9 items-center gap-3 border-b border-(--guide)">
                  <Checkbox />
                </div>
              ))}
            </div>
          </section>
          <RuledSection label="Notes" zone="notes" className="flex-1" />
        </div>
      </div>
    </div>
  ),

  weekly: () => (
    <div className={pad}>
      <Header title="Week of" meta="Focus" metaZone="focus" />
      <div className="mt-8 grid flex-1 grid-cols-2 grid-rows-4 gap-4" data-zone="days">
        {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "Notes"].map((day, i) => (
          <section
            key={day}
            className={cn(
              "flex flex-col rounded-xl border border-(--guide-strong) p-4",
              i === 7 && "border-brand-accent/60 bg-brand-accent/[0.04]",
            )}
          >
            <Label className={cn(i === 7 && "text-brand-accent")}>{day}</Label>
            {/* The Notes box is its own zone; nested zones are measured separately. */}
            <div
              className="mt-1 flex-1"
              style={ruled(28)}
              data-rule={28}
              {...(i === 7 ? { "data-zone": "notes" } : { "data-slot": day })}
            />
          </section>
        ))}
      </div>
    </div>
  ),

  monthly: () => (
    <div className={pad}>
      <Header title="Month" meta="Year" metaZone="year" />
      <div className="mt-8 grid grid-cols-7 gap-2 pb-2">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <Label key={d} className="text-center">
            {d}
          </Label>
        ))}
      </div>
      <div className="grid flex-1 grid-cols-7 grid-rows-5 gap-2" data-zone="days" data-inset={6} data-top={22}>
        {range(35).map((i) => (
          <div key={i} {...(i < 31 ? { "data-slot": i + 1 } : {})} className="rounded-lg border border-(--guide-strong) p-2">
            <span className="text-[11px] font-medium text-zinc-300 tabular-nums dark:text-zinc-600">{i + 1 <= 31 ? i + 1 : ""}</span>
          </div>
        ))}
      </div>
      <RuledSection label="Goals" zone="goals" className="mt-8 h-36" labelClassName="text-brand-accent" />
    </div>
  ),

  "content-plan": () => (
    <div className={pad}>
      <Header title="Content plan" meta="Month" metaZone="month" />
      <div className="mt-8 grid grid-cols-[2.2fr_1fr_0.8fr_1fr] gap-4 rounded-lg bg-brand-accent/[0.06] px-4 py-3">
        {["Idea", "Platform", "Due", "Status"].map((h) => (
          <Label key={h} data-col={h.toLowerCase()} className="text-brand-accent">
            {h}
          </Label>
        ))}
      </div>
      <div className="flex flex-1 flex-col" data-zone="plan">
        {range(16).map((i) => (
          <div key={i} data-slot={i + 1} className="grid flex-1 grid-cols-[2.2fr_1fr_0.8fr_1fr] items-center gap-4 border-b border-(--guide) px-4">
            <span />
            <span />
            <span />
            <span className="h-5 w-20 rounded-full border border-dashed border-(--guide-strong)" />
          </div>
        ))}
      </div>
    </div>
  ),

  brainstorm: () => {
    const nodes = [
      [180, 210], [636, 210], [120, 528], [696, 528], [180, 846], [636, 846],
    ];
    return (
      <div className="absolute inset-0">
        <div className="absolute top-14 left-16">
          <Label>Brainstorm</Label>
        </div>
        <svg viewBox={`0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}`} className="absolute inset-0 size-full" aria-hidden>
          {nodes.map(([x, y]) => (
            <path
              key={`${x}-${y}`}
              d={`M408 528 Q ${(408 + x) / 2} ${y < 528 ? y + 80 : y > 528 ? y - 80 : 528 - 60} ${x} ${y}`}
              fill="none"
              strokeWidth={1.5}
              strokeDasharray="6 6"
              className="stroke-(--guide-strong)"
            />
          ))}
        </svg>
        {nodes.map(([x, y], i) => (
          <div
            key={`n${x}-${y}`}
            data-zone-slot="ideas"
            data-slot={i + 1}
            data-inset={10}
            style={{ left: x - 80, top: y - 32 }}
            className={cn(
              "absolute flex h-16 w-40 items-center justify-center rounded-2xl border border-dashed",
              i % 2 ? "border-sky-300 bg-sky-50 dark:border-sky-400/30 dark:bg-sky-400/10" : "border-amber-300 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-400/10",
            )}
          >
            <Label data-placeholder={`ideas:${i + 1}`}>Idea {i + 1}</Label>
          </div>
        ))}
        <div
          data-zone="main"
          data-inset={28}
          style={{ left: 408 - 120, top: 528 - 64 }}
          className="absolute flex h-32 w-60 items-center justify-center rounded-[50%] bg-brand shadow-lg shadow-brand/20"
        >
          <span data-placeholder="main" className="text-[13px] font-semibold tracking-[0.14em] text-white/90 uppercase">
            Main idea
          </span>
        </div>
      </div>
    );
  },

  "idea-journal": () => {
    const tones = [
      "bg-amber-100/70 dark:bg-amber-400/10",
      "bg-sky-100/70 dark:bg-sky-400/10",
      "bg-rose-100/70 dark:bg-rose-400/10",
      "bg-emerald-100/70 dark:bg-emerald-400/10",
      "bg-brand-accent/10",
      "bg-amber-100/70 dark:bg-amber-400/10",
    ];
    return (
      <div className={pad}>
        <div className="flex items-center gap-3 border-b-2 border-(--guide-strong) pb-4">
          <span className="text-2xl">💡</span>
          <Label>Idea journal</Label>
        </div>
        <div className="mt-8 grid flex-1 grid-cols-2 grid-rows-3 gap-6" data-zone="ideas">
          {tones.map((tone, i) => (
            <div key={i} className={cn("flex flex-col rounded-lg p-5 shadow-sm", tone, i % 2 ? "rotate-[0.6deg]" : "-rotate-[0.6deg]")}>
              <Label>Idea</Label>
              <div className="mt-1 flex-1" style={ruled(28)} data-slot={i + 1} data-rule={28} />
            </div>
          ))}
        </div>
      </div>
    );
  },

  "study-notes": () => (
    <div className={pad}>
      <Header title="Topic" />
      <RuledSection label="Key points" zone="key-points" className="mt-8 flex-1" labelClassName="text-brand-accent" />
      <RuledSection label="Details" zone="details" className="mt-6 flex-1" labelClassName="text-brand-accent" />
      <section className="mt-6 flex h-40 flex-col rounded-xl bg-amber-100/60 p-5 dark:bg-amber-400/10">
        <Label className="text-amber-600 dark:text-amber-300">Recap</Label>
        <div className="mt-1 flex-1" style={ruled(28)} data-zone="recap" data-rule={28} />
      </section>
    </div>
  ),

  cornell: () => (
    <div className="absolute inset-0 flex flex-col">
      <div className="px-16 pt-14">
        <Header />
      </div>
      <div className="mx-16 grid flex-1 grid-cols-[30%_1fr] border-b-2 border-(--guide-strong)">
        <section className="flex flex-col border-r-2 border-(--guide-strong) pt-6 pr-6">
          <Label className="text-brand-accent">Cues</Label>
          {/* Unruled, but on the same rhythm as the notes so cues line up with them. */}
          <div className="mt-1 flex-1" data-zone="cues" data-rule={LINE} />
        </section>
        <RuledSection label="Notes" zone="notes" className="pt-6 pl-6" labelClassName="text-brand-accent" />
      </div>
      <RuledSection label="Summary" zone="summary" className="mx-16 h-52 pt-6 pb-14" labelClassName="text-brand-accent" />
    </div>
  ),

  research: () => (
    <div className={pad}>
      <Header title="Research topic" />
      <section className="mt-8 rounded-xl border border-brand-accent/70 bg-brand-accent/[0.04] p-5">
        <Label className="text-brand-accent">Question</Label>
        <div className="mt-1 h-16" style={ruled()} data-zone="question" data-rule={LINE} />
      </section>
      <section className="mt-8">
        <Label>Sources</Label>
        <div className="mt-2" data-zone="sources" data-inset={36}>
          {range(5).map((i) => (
            <div key={i} data-slot={i + 1} className="flex h-10 items-center gap-3 border-b border-(--guide)">
              <span className="flex size-6 items-center justify-center rounded-full bg-brand-accent/10 text-[11px] font-semibold text-brand-accent">
                {i + 1}
              </span>
            </div>
          ))}
        </div>
      </section>
      <RuledSection label="Findings" zone="findings" className="mt-8 flex-1" />
    </div>
  ),

  "project-plan": () => (
    <div className={pad}>
      <Header title="Project" meta="Deadline" metaZone="deadline" />
      <section className="mt-8">
        <Label>Milestones</Label>
        <div className="relative mt-5 flex justify-between px-2" data-zone="milestones" data-top={6}>
          <div className="absolute inset-x-2 top-2 h-0.5 bg-(--guide-strong)" />
          {range(4).map((i) => (
            <div key={i} className="relative flex flex-col items-center gap-2">
              <span className={cn("size-4 rounded-full ring-4 ring-white dark:ring-zinc-900", i === 0 ? "bg-brand" : "bg-(--guide-strong)")} />
              <span data-slot={i + 1} className="h-px w-24 bg-(--guide)" />
            </div>
          ))}
        </div>
      </section>
      <div className="mt-10 grid flex-1 grid-cols-3 gap-4">
        {[
          ["To do", "bg-zinc-400"],
          ["In progress", "bg-amber-400"],
          ["Done", "bg-emerald-400"],
        ].map(([title, dot], c) => (
          <section key={title} data-zone={["todo", "doing", "done"][c]} data-inset={10} data-top={8} className="flex flex-col gap-3 rounded-xl bg-zinc-500/[0.05] p-4">
            <div className="flex items-center gap-2">
              <span className={cn("size-2 rounded-full", dot)} />
              <Label>{title}</Label>
            </div>
            {range(5).map((i) => (
              <div key={i} data-slot={i + 1} className="h-20 rounded-lg border border-dashed border-(--guide-strong) bg-white/60 dark:bg-zinc-900/60" />
            ))}
          </section>
        ))}
      </div>
    </div>
  ),

  "tech-notes": () => (
    <div className={pad}>
      <Header title="Topic" meta="Ticket / PR" metaZone="ticket" />
      <RuledSection label="Context" zone="context" className="mt-8 h-32" />
      <section className="mt-6">
        <Label>Code</Label>
        <div data-zone="code" data-placeholder="code" className="mt-3 flex h-72 gap-4 rounded-xl bg-zinc-900 p-5 font-mono text-[12px] text-zinc-600 dark:bg-black/60">
          <div className="flex flex-col gap-[7px] text-right tabular-nums select-none">
            {range(10).map((i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>
          <div className="flex-1 border-l border-zinc-800 pl-4" />
        </div>
      </section>
      <section className="mt-6 flex h-32 flex-col border-l-4 border-emerald-400 bg-emerald-50/70 py-4 pr-5 pl-5 dark:bg-emerald-400/10">
        <Label className="text-emerald-600 dark:text-emerald-300">Decision</Label>
        <div className="mt-1 flex-1" style={ruled(28)} data-zone="decision" data-rule={28} />
      </section>
      <RuledSection label="Notes" zone="notes" className="mt-6 flex-1" />
    </div>
  ),
};

/**
 * Printed placeholder labels that hide while an element filling them is on
 * the page (elements carry the matching `data-fill`).
 */
const PLACEHOLDERS: Partial<Record<PageTemplate, string[]>> = {
  brainstorm: ["main", ...range(6).map((i) => `ideas:${i + 1}`)],
  "tech-notes": ["code"],
};
const placeholderCss = (keys: string[]) =>
  keys.map((k) => `[data-surface]:has([data-fill="${k}"]) [data-placeholder="${k}"]{visibility:hidden}`).join("");

/** The paper for one notebook page, with its template's guides. */
export function PageSurface({
  template,
  className,
  style,
  children,
}: {
  template: PageTemplate;
  className?: string;
  style?: CSSProperties;
  children?: React.ReactNode;
}) {
  return (
    <div
      data-surface={template}
      className={cn(
        "relative overflow-hidden bg-white text-zinc-900 select-none dark:bg-zinc-900 dark:text-zinc-100",
        "[--guide-strong:var(--color-zinc-300)] [--guide:var(--color-zinc-200)] dark:[--guide-strong:var(--color-zinc-700)] dark:[--guide:var(--color-zinc-800)]",
        className,
      )}
      style={{ ...style, width: PAGE_WIDTH, height: PAGE_HEIGHT }}
    >
      {PLACEHOLDERS[template] && <style>{placeholderCss(PLACEHOLDERS[template])}</style>}
      {templates[template]()}
      {children}
    </div>
  );
}
