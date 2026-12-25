import { cn } from "@/lib/utils";

/** The drawings the API names for a sample's cover (see SampleCatalog.ArtOf). */
export type SampleArt = "onion" | "lanes" | "blocks";

const INK = "#0b1020";
const LINE = "#4b5563";

function Label({ x, y, size = 17, children, fill = INK }: { x: number; y: number; size?: number; children: React.ReactNode; fill?: string }) {
  return (
    <text x={x} y={y} textAnchor="middle" fontSize={size} fontWeight={800} fill={fill} fontFamily="var(--font-sans), system-ui, sans-serif">
      {children}
    </text>
  );
}

function Title({ main, sub }: { main: string; sub: string }) {
  return (
    <>
      <Label x={150} y={348} size={21}>
        {main}
      </Label>
      <Label x={150} y={370} size={13} fill="#475569">
        {sub}
      </Label>
    </>
  );
}

/** The dependency rule as rings, like the textbook picture: Presentation and Infrastructure share the outer ring. */
function Onion() {
  const cx = 150;
  const cy = 164;
  return (
    <>
      <circle cx={cx} cy={cy} r={128} fill="#38b6ff" stroke={LINE} strokeWidth={2} />
      <path d={`M ${cx - 128} ${cy} A 128 128 0 0 1 ${cx + 128} ${cy} Z`} fill="#9de064" stroke={LINE} strokeWidth={2} />
      <circle cx={cx} cy={cy} r={92} fill="#ff5757" stroke={LINE} strokeWidth={2} />
      <circle cx={cx} cy={cy} r={54} fill="#8888cc" stroke={LINE} strokeWidth={2} />
      <Label x={cx} y={cy - 100} size={16}>
        Presentation
      </Label>
      <Label x={cx} y={cy - 56} size={16}>
        Application
      </Label>
      <Label x={cx} y={cy + 6} size={17}>
        Domain
      </Label>
      <Label x={cx} y={cy + 108} size={16}>
        Infrastructure
      </Label>
      <Title main="Clean Architecture" sub="with ASP.NET" />
    </>
  );
}

/** Commands on one lane, queries on the other, MediatR in the middle. */
function Lanes() {
  return (
    <>
      <rect x={24} y={30} width={252} height={132} rx={20} fill="#ff7a59" stroke={LINE} strokeWidth={2} />
      <rect x={24} y={186} width={252} height={132} rx={20} fill="#38b6ff" stroke={LINE} strokeWidth={2} />
      <Label x={150} y={78} size={24}>
        Command
      </Label>
      <Label x={150} y={102} size={13} fill="#1f2937">
        changes state
      </Label>
      <path d="M 70 130 H 222 m -12 -9 l 12 9 l -12 9" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      <Label x={150} y={236} size={24}>
        Query
      </Label>
      <Label x={150} y={260} size={13} fill="#1f2937">
        only reads
      </Label>
      <path d="M 230 288 H 78 m 12 -9 l -12 9 l 12 9" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={150} cy={174} r={38} fill="#8888cc" stroke="#ffffff" strokeWidth={6} />
      <circle cx={150} cy={174} r={38} fill="none" stroke={LINE} strokeWidth={2} />
      <Label x={150} y={179} size={14} fill="#ffffff">
        MediatR
      </Label>
      <Title main="CQRS" sub="with MediatR" />
    </>
  );
}

/** Four building blocks with studs: entity, value object, aggregate, event. */
function Blocks() {
  const blocks = [
    { x: 24, y: 40, fill: "#ffc233", lines: ["Entity"] },
    { x: 158, y: 40, fill: "#9de064", lines: ["Value", "Object"] },
    { x: 24, y: 178, fill: "#38b6ff", lines: ["Aggregate"] },
    { x: 158, y: 178, fill: "#ff5757", lines: ["Domain", "Event"] },
  ];
  return (
    <>
      {blocks.map((b) => (
        <g key={b.lines.join()}>
          <circle cx={b.x + 36} cy={b.y - 2} r={9} fill={b.fill} stroke={LINE} strokeWidth={2} />
          <circle cx={b.x + 82} cy={b.y - 2} r={9} fill={b.fill} stroke={LINE} strokeWidth={2} />
          <rect x={b.x} y={b.y} width={118} height={118} rx={16} fill={b.fill} stroke={LINE} strokeWidth={2} />
          {b.lines.map((line, i) => (
            <Label key={line} x={b.x + 59} y={b.y + (b.lines.length === 1 ? 66 : 54 + i * 22)} size={b.lines.length === 1 && line.length > 7 ? 16 : 18}>
              {line}
            </Label>
          ))}
        </g>
      ))}
      <Title main="DDD" sub="building blocks" />
    </>
  );
}

const ARTS: Record<SampleArt, () => React.JSX.Element> = { onion: Onion, lanes: Lanes, blocks: Blocks };

export function isSampleArt(value: string): value is SampleArt {
  return value in ARTS;
}

/** A sample notebook's cover: a drawing on white paper, with the same spine and page edge as every other notebook. */
export function SampleCover({ art, className }: { art: SampleArt; className?: string }) {
  const Art = ARTS[art];
  return (
    <div className={cn("relative overflow-hidden rounded-l-md rounded-r-2xl bg-white", className)}>
      <svg viewBox="0 0 300 400" className="absolute inset-0 size-full" role="img" aria-hidden preserveAspectRatio="xMidYMid slice">
        <Art />
      </svg>
      <div aria-hidden className="absolute inset-y-0 left-0 w-[6%] min-w-1.5 bg-gradient-to-r from-black/25 to-transparent" />
      <div aria-hidden className="absolute inset-y-0 left-[6%] w-px bg-black/10" />
      <div aria-hidden className="absolute inset-y-2 right-0 w-1 rounded-l-sm bg-black/10" />
    </div>
  );
}
