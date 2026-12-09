import type { PageTemplate } from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

/**
 * Miniature page drawings for each template. All drawn on a 90×120 canvas
 * (3:4 like a page); guides use currentColor so they adapt to the theme.
 */

const W = 90;
const H = 120;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const guide = "stroke-current";
const accent = "fill-brand-accent/80";
const accentSoft = "fill-brand-accent/15";
const ink = "fill-zinc-400/70 dark:fill-zinc-500/70";

/** A rounded "text" bar. */
function Bar({ x, y, w, h = 2.5, className = ink }: { x: number; y: number; w: number; h?: number; className?: string }) {
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} className={className} />;
}

function Title({ w = 38 }: { w?: number }) {
  return (
    <>
      <Bar x={8} y={8} w={w} h={4} className={accent} />
      <Bar x={8} y={15} w={18} h={2} />
    </>
  );
}

function Check({ x, y, done }: { x: number; y: number; done?: boolean }) {
  return (
    <rect
      x={x}
      y={y}
      width={4}
      height={4}
      rx={1}
      strokeWidth={0.6}
      className={cn("stroke-current", done ? accent : "fill-none")}
    />
  );
}

const drawings: Record<PageTemplate, () => React.ReactNode> = {
  blank: () => null,

  lined: () => (
    <>
      <line x1={16} y1={0} x2={16} y2={H} strokeWidth={0.6} className="stroke-rose-400/60" />
      {range(13).map((i) => (
        <line key={i} x1={0} y1={14 + i * 8} x2={W} y2={14 + i * 8} strokeWidth={0.5} className={guide} />
      ))}
    </>
  ),

  grid: () => (
    <>
      {range(11).map((i) => (
        <line key={`v${i}`} x1={5 + i * 8} y1={0} x2={5 + i * 8} y2={H} strokeWidth={0.4} className={guide} />
      ))}
      {range(15).map((i) => (
        <line key={`h${i}`} x1={0} y1={4 + i * 8} x2={W} y2={4 + i * 8} strokeWidth={0.4} className={guide} />
      ))}
    </>
  ),

  dotted: () =>
    range(10).flatMap((c) =>
      range(14).map((r) => (
        <circle key={`${c}-${r}`} cx={9 + c * 8} cy={8 + r * 8} r={0.8} className="fill-current" />
      )),
    ),

  daily: () => (
    <>
      <Title />
      {range(9).map((i) => (
        <g key={i}>
          <Bar x={8} y={26 + i * 10} w={7} h={2} />
          <line x1={18} y1={27 + i * 10} x2={54} y2={27 + i * 10} strokeWidth={0.5} className={guide} />
        </g>
      ))}
      <rect x={30} y={34} width={22} height={7} rx={2} className={accentSoft} />
      <rect x={60} y={24} width={23} height={88} rx={3} strokeWidth={0.5} className="fill-none stroke-current" />
      <Bar x={63} y={28} w={12} h={2.5} className={accent} />
      {range(6).map((i) => (
        <g key={i}>
          <Check x={63} y={35 + i * 9} done={i < 2} />
          <Bar x={69} y={36 + i * 9} w={11} h={2} />
        </g>
      ))}
    </>
  ),

  weekly: () => (
    <>
      <Title />
      {range(8).map((i) => {
        const x = 8 + (i % 2) * 38;
        const y = 24 + Math.floor(i / 2) * 23;
        return (
          <g key={i}>
            <rect x={x} y={y} width={36} height={21} rx={2.5} strokeWidth={0.5} className={cn("stroke-current", i === 7 ? accentSoft : "fill-none")} />
            <Bar x={x + 3} y={y + 3} w={i === 7 ? 10 : 8} h={2} className={i === 7 ? accent : ink} />
            {i < 7 && <Bar x={x + 3} y={y + 9} w={20 - (i % 3) * 4} h={1.6} className={ink} />}
          </g>
        );
      })}
    </>
  ),

  monthly: () => (
    <>
      <Title w={30} />
      {range(7).map((c) => (
        <Bar key={c} x={9 + c * 10.6} y={25} w={6} h={1.8} />
      ))}
      {range(5).flatMap((r) =>
        range(7).map((c) => {
          const n = r * 7 + c;
          return (
            <g key={n}>
              <rect
                x={8 + c * 10.6}
                y={31 + r * 13}
                width={9.6}
                height={12}
                rx={1.5}
                strokeWidth={0.4}
                className={cn("stroke-current", n === 11 ? accentSoft : "fill-none")}
              />
              {[4, 11, 19, 26].includes(n) && <circle cx={11 + c * 10.6} cy={35 + r * 13} r={1} className={accent} />}
            </g>
          );
        }),
      )}
      <Bar x={8} y={100} w={14} h={2.5} className={accent} />
      <Bar x={8} y={106} w={60} h={1.8} />
      <Bar x={8} y={111} w={44} h={1.8} />
    </>
  ),

  "content-plan": () => {
    const status = ["fill-emerald-400/80", "fill-amber-400/80", "fill-sky-400/80", "fill-emerald-400/80", "fill-rose-400/80", "fill-amber-400/80", "fill-sky-400/80"];
    return (
      <>
        <Title />
        <rect x={8} y={24} width={74} height={8} rx={2} className={accentSoft} />
        {[11, 44, 64].map((x) => (
          <Bar key={x} x={x} y={27} w={12} h={2} className={accent} />
        ))}
        {range(7).map((i) => (
          <g key={i}>
            <line x1={8} y1={42 + i * 11} x2={82} y2={42 + i * 11} strokeWidth={0.4} className={guide} />
            <Bar x={11} y={35.5 + i * 11} w={24 - (i % 3) * 5} h={2} />
            <Bar x={44} y={35.5 + i * 11} w={12} h={2} />
            <rect x={64} y={34.5 + i * 11} width={14} height={4} rx={2} className={status[i]} />
          </g>
        ))}
      </>
    );
  },

  brainstorm: () => {
    const nodes = [
      [16, 22], [74, 22], [8, 60], [82, 60], [16, 98], [74, 98],
    ];
    return (
      <>
        {nodes.map(([x, y]) => (
          <line key={`l${x}${y}`} x1={45} y1={60} x2={x} y2={y} strokeWidth={0.6} className={guide} />
        ))}
        {nodes.map(([x, y], i) => (
          <rect key={`n${x}${y}`} x={x - 9} y={y - 5} width={18} height={10} rx={5} className={i % 2 ? "fill-sky-400/30" : "fill-amber-400/35"} />
        ))}
        <ellipse cx={45} cy={60} rx={17} ry={11} className={accent} />
        <Bar x={36} y={58.5} w={18} h={3} className="fill-white/90" />
      </>
    );
  },

  "idea-journal": () => {
    const tones = ["fill-amber-300/50", "fill-sky-300/50", "fill-rose-300/50", "fill-emerald-300/50", "fill-violet-300/50", "fill-amber-300/50"];
    return (
      <>
        <circle cx={11} cy={11} r={4} className="fill-amber-400" />
        <Bar x={18} y={9} w={30} h={4} className={accent} />
        {range(6).map((i) => {
          const x = 8 + (i % 2) * 38;
          const y = 22 + Math.floor(i / 2) * 31;
          return (
            <g key={i} transform={`rotate(${i % 2 ? 1.5 : -1.5} ${x + 18} ${y + 14})`}>
              <rect x={x} y={y} width={36} height={28} rx={2} className={tones[i]} />
              <Bar x={x + 4} y={y + 5} w={18} h={2.5} className="fill-zinc-500/70" />
              <Bar x={x + 4} y={y + 12} w={26} h={1.6} />
              <Bar x={x + 4} y={y + 17} w={20} h={1.6} />
            </g>
          );
        })}
      </>
    );
  },

  "study-notes": () => (
    <>
      <Title w={44} />
      {[26, 62].map((y) => (
        <g key={y}>
          <Bar x={8} y={y} w={30} h={3} className={accent} />
          {range(3).map((i) => (
            <g key={i}>
              <circle cx={10} cy={y + 9 + i * 7} r={1.2} className="fill-current" />
              <Bar x={14} y={y + 8 + i * 7} w={60 - i * 10} h={2} />
            </g>
          ))}
        </g>
      ))}
      <rect x={8} y={96} width={74} height={16} rx={3} className="fill-amber-300/40" />
      <Bar x={12} y={100} w={20} h={2.5} className="fill-amber-600/70" />
      <Bar x={12} y={106} w={56} h={1.8} />
    </>
  ),

  cornell: () => (
    <>
      <Bar x={8} y={7} w={40} h={4} className={accent} />
      <line x1={0} y1={17} x2={W} y2={17} strokeWidth={0.6} className={guide} />
      <line x1={28} y1={17} x2={28} y2={92} strokeWidth={0.6} className={guide} />
      <line x1={0} y1={92} x2={W} y2={92} strokeWidth={0.6} className={guide} />
      {[24, 46, 68].map((y) => (
        <Bar key={y} x={6} y={y} w={16} h={2.5} className={accent} />
      ))}
      {range(9).map((i) => (
        <line key={i} x1={33} y1={26 + i * 7.5} x2={84} y2={26 + i * 7.5} strokeWidth={0.4} className={guide} />
      ))}
      <Bar x={6} y={98} w={18} h={2.5} className={accent} />
      <Bar x={6} y={105} w={76} h={1.8} />
      <Bar x={6} y={110} w={58} h={1.8} />
    </>
  ),

  research: () => (
    <>
      <Title w={34} />
      <rect x={8} y={24} width={74} height={18} rx={3} strokeWidth={0.8} className="fill-brand-accent/10 stroke-brand-accent/60" />
      <Bar x={12} y={28} w={16} h={2.5} className={accent} />
      <Bar x={12} y={34} w={58} h={2} />
      <Bar x={8} y={50} w={18} h={2.5} className={accent} />
      {range(3).map((i) => (
        <g key={i}>
          <circle cx={11} cy={60 + i * 8} r={2.4} className={accentSoft} />
          <Bar x={16} y={59 + i * 8} w={50 - i * 8} h={2} />
        </g>
      ))}
      <Bar x={8} y={88} w={18} h={2.5} className={accent} />
      {range(3).map((i) => (
        <line key={i} x1={8} y1={98 + i * 6.5} x2={82} y2={98 + i * 6.5} strokeWidth={0.4} className={guide} />
      ))}
    </>
  ),

  "project-plan": () => (
    <>
      <Title />
      <line x1={12} y1={30} x2={78} y2={30} strokeWidth={0.8} className={guide} />
      {[12, 34, 56, 78].map((x, i) => (
        <circle key={x} cx={x} cy={30} r={2.6} className={i < 2 ? accent : "fill-zinc-300 dark:fill-zinc-600"} />
      ))}
      {range(3).map((c) => {
        const x = 8 + c * 25;
        const cards = [3, 2, 1][c];
        const tone = ["fill-zinc-400/20", "fill-amber-400/30", "fill-emerald-400/30"][c];
        return (
          <g key={c}>
            <rect x={x} y={40} width={23} height={72} rx={3} className="fill-zinc-400/10" />
            <Bar x={x + 3} y={44} w={10} h={2} className={accent} />
            {range(cards).map((i) => (
              <g key={i}>
                <rect x={x + 2.5} y={50 + i * 17} width={18} height={14} rx={2} className={tone} />
                <Bar x={x + 5} y={54 + i * 17} w={12} h={1.6} />
                <Bar x={x + 5} y={58 + i * 17} w={8} h={1.6} />
              </g>
            ))}
          </g>
        );
      })}
    </>
  ),

  "tech-notes": () => (
    <>
      <Title w={42} />
      <Bar x={8} y={24} w={70} h={2} />
      <Bar x={8} y={29} w={52} h={2} />
      <rect x={8} y={37} width={74} height={38} rx={3} className="fill-zinc-800 dark:fill-zinc-950" />
      {[
        [12, 18, "fill-sky-400"],
        [16, 30, "fill-emerald-400"],
        [16, 22, "fill-amber-300"],
        [20, 34, "fill-zinc-400"],
        [16, 14, "fill-rose-400"],
        [12, 8, "fill-sky-400"],
      ].map(([x, w, c], i) => (
        <Bar key={i} x={x as number} y={42 + i * 5} w={w as number} h={2} className={c as string} />
      ))}
      <rect x={8} y={82} width={74} height={14} rx={3} className="fill-emerald-400/20" />
      <rect x={8} y={82} width={2} height={14} className="fill-emerald-500" />
      <Bar x={14} y={86} w={18} h={2.5} className="fill-emerald-600/80" />
      <Bar x={14} y={91} w={50} h={1.8} />
      <Bar x={8} y={103} w={64} h={2} />
      <Bar x={8} y={108} w={44} h={2} />
    </>
  ),
};

export function TemplatePreview({ template, className }: { template: PageTemplate; className?: string }) {
  return (
    <div className={cn("relative aspect-[3/4] overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-black/5 dark:bg-card dark:ring-white/10", className)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden
        className="absolute inset-0 size-full text-zinc-300 dark:text-zinc-700"
        preserveAspectRatio="xMidYMid slice"
      >
        {drawings[template]()}
      </svg>
    </div>
  );
}
