import type { InkColor } from "@/lib/notebooks/elements";

/**
 * Small hand-drawn icons for diagrams and notes (a light bulb by an idea, a
 * gear by a process). Each is a few pen strokes in a 100×100 box; the
 * diagram builder scales them and adds the wobble of a real pen.
 */

type P = { x: number; y: number };
export type Doodle = {
  strokes: P[][];
  /** Indices of closed strokes to tint inside. */
  fill?: number[];
  /** Its natural color (a sun is amber); otherwise it takes its node's color. */
  color?: InkColor;
};

const p = (x: number, y: number): P => ({ x, y });
const poly = (...xy: number[]): P[] => Array.from({ length: xy.length / 2 }, (_, i) => p(xy[i * 2], xy[i * 2 + 1]));
const T = Math.PI * 2;

/** An elliptical arc from angle a0 to a1 (radians, clockwise on screen). */
function arc(cx: number, cy: number, rx: number, a0 = 0, a1 = T, ry = rx, tilt = 0): P[] {
  const n = Math.max(8, Math.ceil((Math.abs(a1 - a0) * Math.max(rx, ry)) / 5));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    return p(cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt));
  });
}

const rays = (cx: number, cy: number, r0: number, r1: number, count: number, from = 0, span = T): P[][] =>
  Array.from({ length: count }, (_, i) => {
    const a = from + (span * i) / (span >= T ? count : Math.max(1, count - 1));
    return [p(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0), p(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1)];
  });

function star(cx: number, cy: number, r: number): P[] {
  const pts: P[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(p(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr));
  }
  return pts;
}

function heart(): P[] {
  return Array.from({ length: 41 }, (_, i) => {
    const t = (i / 40) * T;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return p(50 + x * 2.4, 46 - y * 2.4);
  });
}

function quad(a: P, c: P, b: P, n = 14): P[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return p((1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y);
  });
}

const cloud = (): P[] => [
  ...arc(30, 58, 14, Math.PI * 0.5, Math.PI * 1.5),
  ...arc(52, 44, 18, Math.PI * 1.1, Math.PI * 1.95),
  ...arc(72, 57, 14, Math.PI * 1.5, Math.PI * 2.5),
  p(30, 71),
];

const rect = (x0: number, y0: number, x1: number, y1: number) => poly(x0, y0, x1, y0, x1, y1, x0, y1, x0, y0);

const person = (cx: number, cy: number, s: number): P[][] => [
  arc(cx, cy - 26 * s, 11 * s),
  poly(cx, cy - 14 * s, cx, cy + 16 * s),
  poly(cx - 20 * s, cy - 2 * s, cx + 20 * s, cy - 2 * s),
  poly(cx - 15 * s, cy + 40 * s, cx, cy + 16 * s, cx + 15 * s, cy + 40 * s),
];

export const DOODLES = {
  lightbulb: {
    strokes: [[...arc(50, 40, 24, Math.PI * 0.72, Math.PI * 2.28), p(58, 72), p(42, 72), p(40.5, 60)], poly(42, 79, 58, 79), poly(45, 86, 55, 86), ...rays(50, 40, 30, 38, 5, Math.PI * 1.1, Math.PI * 0.8)],
    fill: [0],
    color: "amber",
  },
  star: { strokes: [star(50, 52, 40)], fill: [0], color: "amber" },
  sparkle: { strokes: [poly(50, 8, 58, 42, 92, 50, 58, 58, 50, 92, 42, 58, 8, 50, 42, 42, 50, 8)], fill: [0], color: "amber" },
  gear: { strokes: [arc(50, 50, 22), arc(50, 50, 8), ...rays(50, 50, 22, 34, 8)], fill: [0], color: "violet" },
  check: { strokes: [poly(16, 52, 40, 76, 86, 24)], color: "emerald" },
  cross: { strokes: [poly(20, 20, 80, 80), poly(80, 20, 20, 80)], color: "rose" },
  warning: { strokes: [poly(50, 10, 90, 84, 10, 84, 50, 10), poly(50, 36, 50, 60), arc(50, 71, 2.5)], fill: [0], color: "amber" },
  heart: { strokes: [heart()], fill: [0], color: "rose" },
  cloud: { strokes: [cloud()], fill: [0], color: "sky" },
  sun: { strokes: [arc(50, 50, 17), ...rays(50, 50, 26, 40, 8)], fill: [0], color: "amber" },
  drop: { strokes: [[p(50, 8), ...arc(50, 62, 24, -Math.PI * 0.22, Math.PI * 1.22), p(50, 8)]], fill: [0], color: "sky" },
  leaf: { strokes: [[...quad(p(14, 86), p(14, 14), p(86, 14)), ...quad(p(86, 14), p(86, 86), p(14, 86)).slice(1)], poly(14, 86, 66, 34)], fill: [0], color: "emerald" },
  tree: { strokes: [poly(45, 92, 45, 62), poly(55, 92, 55, 62), [...arc(50, 38, 27, Math.PI * 0.62, Math.PI * 2.38)]], fill: [2], color: "emerald" },
  mountain: { strokes: [poly(6, 86, 36, 28, 54, 58, 68, 40, 94, 86, 6, 86), poly(28, 44, 36, 50, 44, 44)], fill: [0], color: "violet" },
  fire: {
    strokes: [[...quad(p(50, 92), p(14, 86), p(28, 48)), ...quad(p(28, 48), p(40, 56), p(44, 40)).slice(1), ...quad(p(44, 40), p(46, 20), p(58, 8)).slice(1), ...quad(p(58, 8), p(62, 40), p(72, 46)).slice(1), ...quad(p(72, 46), p(88, 84), p(50, 92)).slice(1)]],
    fill: [0],
    color: "rose",
  },
  bolt: { strokes: [poly(58, 6, 24, 54, 48, 54, 40, 94, 76, 40, 52, 40, 58, 6)], fill: [0], color: "amber" },
  person: { strokes: person(50, 48, 1), color: "violet" },
  team: { strokes: [...person(32, 52, 0.78), ...person(68, 52, 0.78)], color: "violet" },
  book: { strokes: [poly(50, 24, 12, 16, 12, 78, 50, 86, 88, 78, 88, 16, 50, 24), poly(50, 24, 50, 86), poly(22, 32, 42, 36), poly(58, 36, 78, 32)], fill: [0], color: "sky" },
  document: { strokes: [poly(24, 8, 64, 8, 80, 24, 80, 92, 24, 92, 24, 8), poly(64, 8, 64, 24, 80, 24), poly(34, 42, 70, 42), poly(34, 56, 70, 56), poly(34, 70, 58, 70)], fill: [0], color: "sky" },
  clock: { strokes: [arc(50, 50, 38), poly(50, 50, 50, 26), poly(50, 50, 68, 60)], fill: [0], color: "violet" },
  calendar: { strokes: [rect(12, 20, 88, 88), poly(12, 38, 88, 38), poly(32, 10, 32, 28), poly(68, 10, 68, 28), poly(30, 56, 38, 56), poly(48, 56, 56, 56), poly(30, 72, 38, 72)], fill: [0], color: "rose" },
  flag: { strokes: [poly(24, 92, 24, 8), poly(24, 12, 82, 24, 24, 46)], fill: [1], color: "rose" },
  target: { strokes: [arc(46, 54, 36), arc(46, 54, 22), arc(46, 54, 8), poly(46, 54, 88, 12), poly(76, 12, 88, 12, 88, 24)], fill: [2], color: "rose" },
  rocket: {
    strokes: [poly(50, 6, 66, 30, 66, 66, 34, 66, 34, 30, 50, 6), arc(50, 38, 7), poly(34, 50, 20, 74, 34, 68), poly(66, 50, 80, 74, 66, 68), poly(42, 72, 50, 94, 58, 72)],
    fill: [0],
    color: "violet",
  },
  globe: { strokes: [arc(50, 50, 38), arc(50, 50, 16, 0, T, 38), poly(12, 50, 88, 50), poly(18, 30, 82, 30), poly(18, 70, 82, 70)], fill: [0], color: "sky" },
  lock: { strokes: [rect(24, 46, 76, 90), [p(34, 46), ...arc(50, 38, 16, Math.PI, T), p(66, 46)], arc(50, 66, 5)], fill: [0], color: "amber" },
  shield: { strokes: [[p(50, 6), p(84, 18), ...quad(p(84, 18), p(84, 70), p(50, 94)).slice(1), ...quad(p(50, 94), p(16, 70), p(16, 18)).slice(1), p(50, 6)], poly(34, 50, 46, 62, 68, 38)], fill: [0], color: "emerald" },
  search: { strokes: [arc(42, 42, 26), poly(61, 61, 88, 88)], fill: [0], color: "violet" },
  chat: { strokes: [poly(12, 18, 88, 18, 88, 64, 42, 64, 24, 84, 28, 64, 12, 64, 12, 18), poly(28, 36, 72, 36), poly(28, 48, 58, 48)], fill: [0], color: "sky" },
  mail: { strokes: [rect(10, 24, 90, 78), poly(10, 24, 50, 56, 90, 24)], fill: [0], color: "rose" },
  database: {
    strokes: [arc(50, 22, 32, 0, T, 11), [p(18, 22), p(18, 78), ...arc(50, 78, 32, Math.PI, 0, 11).reverse(), p(82, 22)], arc(50, 50, 32, 0, Math.PI, 11)],
    fill: [0],
    color: "emerald",
  },
  computer: { strokes: [rect(12, 14, 88, 64), poly(50, 64, 50, 80), poly(30, 82, 70, 82)], fill: [0], color: "sky" },
  phone: { strokes: [rect(30, 8, 70, 92), poly(44, 18, 56, 18), arc(50, 80, 4)], fill: [0], color: "ink" },
  camera: { strokes: [rect(10, 30, 90, 82), arc(50, 56, 16), poly(32, 30, 40, 18, 60, 18, 68, 30)], fill: [0], color: "ink" },
  money: { strokes: [arc(50, 50, 38), poly(62, 34, 46, 30, 38, 38, 44, 48, 58, 52, 64, 62, 56, 70, 38, 66), poly(50, 22, 50, 78)], fill: [0], color: "emerald" },
  chart: { strokes: [poly(12, 10, 12, 88, 90, 88), rect(22, 60, 34, 88), rect(42, 44, 54, 88), rect(62, 26, 74, 88), poly(20, 46, 44, 30, 62, 36, 86, 12)], fill: [1, 2, 3], color: "emerald" },
  home: { strokes: [poly(10, 50, 50, 14, 90, 50), poly(22, 40, 22, 88, 78, 88, 78, 40), poly(42, 88, 42, 64, 58, 64, 58, 88)], fill: [2], color: "amber" },
  atom: { strokes: [arc(50, 50, 40, 0, T, 14), arc(50, 50, 40, 0, T, 14, Math.PI / 3), arc(50, 50, 40, 0, T, 14, -Math.PI / 3), arc(50, 50, 5)], fill: [3], color: "violet" },
  question: { strokes: [[...arc(50, 32, 18, Math.PI * 1.05, Math.PI * 2.4), p(50, 52), p(50, 62)], arc(50, 80, 3)], color: "violet" },
  arrow: { strokes: [poly(10, 50, 86, 50), poly(66, 30, 88, 50, 66, 70)], color: "ink" },
  scale: { strokes: [poly(50, 12, 50, 86), poly(30, 88, 70, 88), poly(16, 26, 84, 26), poly(16, 26, 6, 54, 26, 54, 16, 26), poly(84, 26, 74, 54, 94, 54, 84, 26)], fill: [3, 4], color: "ink" },
  palette: { strokes: [[...arc(50, 52, 40, Math.PI * 0.35, Math.PI * 2.1), ...quad(p(84, 36), p(60, 52), p(66, 80)).slice(1)], arc(32, 40, 6), arc(50, 30, 6), arc(68, 40, 6), arc(30, 62, 6)], fill: [1, 2, 3, 4], color: "rose" },
  music: { strokes: [poly(34, 74, 34, 18, 80, 10, 80, 66), poly(34, 30, 80, 22), arc(26, 76, 9), arc(72, 68, 9)], fill: [2, 3], color: "violet" },
  plant: { strokes: [poly(50, 90, 50, 40), [...quad(p(50, 58), p(22, 58), p(18, 32)), ...quad(p(18, 32), p(46, 32), p(50, 58)).slice(1)], [...quad(p(50, 46), p(76, 44), p(82, 18)), ...quad(p(82, 18), p(54, 20), p(50, 46)).slice(1)], poly(32, 90, 68, 90)], fill: [1, 2], color: "emerald" },
  brain: {
    strokes: [[...arc(36, 50, 26, Math.PI * 0.5, Math.PI * 1.5), ...arc(64, 50, 26, Math.PI * 1.5, Math.PI * 2.5), p(36, 76)], poly(50, 26, 50, 76), [...arc(32, 44, 9, Math.PI, T)], [...arc(68, 56, 9, 0, Math.PI)]],
    fill: [0],
    color: "rose",
  },
  key: { strokes: [arc(28, 50, 16), poly(44, 50, 90, 50), poly(76, 50, 76, 64), poly(86, 50, 86, 60)], fill: [0], color: "amber" },
  puzzle: { strokes: [[p(14, 30), p(40, 30), ...arc(50, 26, 10, Math.PI * 0.8, Math.PI * 2.2), p(60, 30), p(86, 30), p(86, 86), p(14, 86), p(14, 30)]], fill: [0], color: "sky" },
  pencil: { strokes: [poly(22, 78, 70, 30, 82, 42, 34, 90, 18, 94, 22, 78), poly(64, 36, 76, 48), poly(22, 78, 34, 90)], fill: [0], color: "amber" },
  clipboard: { strokes: [rect(18, 16, 82, 92), rect(36, 8, 64, 24), poly(30, 42, 36, 48, 46, 36), poly(52, 42, 72, 42), poly(30, 62, 36, 68, 46, 56), poly(52, 62, 72, 62), poly(30, 80, 46, 80)], fill: [0], color: "sky" },
  thumbsup: { strokes: [rect(10, 46, 26, 88), [p(26, 50), p(44, 16), ...quad(p(44, 16), p(58, 18), p(54, 40)).slice(1), p(84, 40), ...quad(p(84, 40), p(92, 46), p(84, 56)).slice(1), ...quad(p(84, 56), p(88, 70), p(78, 72)).slice(1), ...quad(p(78, 72), p(80, 86), p(66, 88)).slice(1), p(26, 86)]], fill: [1], color: "emerald" },
  thumbsdown: { strokes: [rect(10, 12, 26, 54), [p(26, 50), p(44, 84), ...quad(p(44, 84), p(58, 82), p(54, 60)).slice(1), p(84, 60), ...quad(p(84, 60), p(92, 54), p(84, 44)).slice(1), ...quad(p(84, 44), p(88, 30), p(78, 28)).slice(1), ...quad(p(78, 28), p(80, 14), p(66, 12)).slice(1), p(26, 14)]], fill: [1], color: "rose" },
  hourglass: { strokes: [poly(24, 10, 76, 10), poly(24, 90, 76, 90), [p(30, 10), ...quad(p(30, 10), p(30, 40), p(50, 50)).slice(1), ...quad(p(50, 50), p(70, 60), p(70, 90)).slice(1)], [p(70, 10), ...quad(p(70, 10), p(70, 40), p(50, 50)).slice(1), ...quad(p(50, 50), p(30, 60), p(30, 90)).slice(1)], poly(38, 86, 50, 72, 62, 86, 38, 86)], fill: [4], color: "amber" },
  flask: { strokes: [poly(38, 8, 38, 40, 14, 86, 86, 86, 62, 40, 62, 8), poly(32, 8, 68, 8), poly(26, 64, 74, 64)], fill: [0], color: "emerald" },
  bubbles: { strokes: [[...arc(42, 44, 30, Math.PI * 0.7, Math.PI * 2.55), p(18, 78), p(28, 64)], arc(30, 44, 3.5), arc(42, 44, 3.5), arc(54, 44, 3.5)], fill: [0], color: "rose" },
  squiggle: { strokes: [Array.from({ length: 41 }, (_, i) => p(8 + i * 2.1, 50 + Math.sin(i / 3.2) * 16))], color: "violet" },
  trophy: { strokes: [[p(28, 12), p(72, 12), ...quad(p(72, 12), p(72, 58), p(50, 60)).slice(1), ...quad(p(50, 60), p(28, 58), p(28, 12)).slice(1)], poly(50, 60, 50, 78), poly(32, 88, 68, 88, 64, 78, 36, 78, 32, 88), arc(22, 28, 9, Math.PI * 0.5, Math.PI * 1.5), arc(78, 28, 9, Math.PI * 1.5, Math.PI * 2.5)], fill: [0], color: "amber" },
} satisfies Record<string, Doodle>;

export type DoodleName = keyof typeof DOODLES;
export const DOODLE_NAMES = Object.keys(DOODLES) as DoodleName[];

/** Words the model may use for an icon, mapped to the doodle that draws it. */
const DOODLE_ALIASES: Record<string, DoodleName> = {
  idea: "lightbulb", bulb: "lightbulb", light: "lightbulb", insight: "lightbulb",
  settings: "gear", process: "gear", cog: "gear", engine: "gear", system: "gear",
  ok: "check", done: "check", yes: "check", success: "check", tick: "check",
  no: "cross", x: "cross", fail: "cross", error: "cross", wrong: "cross",
  alert: "warning", risk: "warning", caution: "warning", danger: "warning",
  love: "heart", like: "heart", health: "heart",
  weather: "cloud", sky: "cloud", rain: "drop", storage: "database", data: "database", db: "database",
  water: "drop", liquid: "drop", nature: "leaf", plant: "plant", growth: "plant", seed: "plant", forest: "tree",
  energy: "bolt", power: "bolt", lightning: "bolt", electricity: "bolt", fast: "bolt",
  user: "person", people: "team", group: "team", users: "team", customer: "person",
  read: "book", learn: "book", study: "book", knowledge: "book", file: "document", note: "document", notes: "document", page: "document",
  time: "clock", schedule: "calendar", date: "calendar", deadline: "calendar",
  goal: "target", aim: "target", focus: "target", objective: "target", milestone: "flag",
  launch: "rocket", start: "rocket", growth_fast: "rocket",
  world: "globe", internet: "globe", web: "globe", earth: "globe", global: "globe",
  security: "lock", secure: "lock", private: "lock", protect: "shield", safety: "shield",
  find: "search", discover: "search", research: "search", magnifier: "search",
  message: "chat", talk: "chat", communication: "chat", email: "mail", letter: "mail",
  server: "database", laptop: "computer", code: "computer", screen: "computer", mobile: "phone",
  photo: "camera", image: "camera", cost: "money", price: "money", finance: "money", dollar: "money",
  graph: "chart", stats: "chart", analytics: "chart", growth_chart: "chart",
  house: "home", science: "atom", physics: "atom", chemistry: "atom",
  why: "question", help: "question", unknown: "question", next: "arrow",
  balance: "scale", justice: "scale", law: "scale", art: "palette", design: "palette", color: "palette",
  sound: "music", audio: "music", mind: "brain", think: "brain", thinking: "brain", memory: "brain",
  access: "key", password: "key", solution: "puzzle", problem: "puzzle", win: "trophy", award: "trophy", achievement: "trophy",
  write: "pencil", edit: "pencil", draw: "pencil", sketch: "pencil", pen: "pencil",
  checklist: "clipboard", todo: "clipboard", tasks: "clipboard", list: "clipboard", outline: "clipboard", plan: "clipboard",
  pro: "thumbsup", pros: "thumbsup", good: "thumbsup", advantage: "thumbsup", like_it: "thumbsup", thumbs_up: "thumbsup",
  con: "thumbsdown", cons: "thumbsdown", bad: "thumbsdown", disadvantage: "thumbsdown", thumbs_down: "thumbsdown",
  wait: "hourglass", duration: "hourglass", timer: "hourglass", patience: "hourglass",
  experiment: "flask", lab: "flask", test: "flask", biology: "flask",
  speech: "bubbles", conversation: "bubbles", dialogue: "bubbles", sentence: "bubbles", quote: "bubbles",
  wave: "squiggle", flow: "squiggle", movement: "squiggle", rhythm: "squiggle",
  heat: "fire", hot: "fire", burn: "fire", spark: "sparkle", magic: "sparkle", new: "sparkle", favorite: "star", important: "star",
};

export function doodleName(v: unknown): DoodleName | undefined {
  if (typeof v !== "string") return undefined;
  const k = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (k in DOODLES) return k as DoodleName;
  return DOODLE_ALIASES[k] ?? DOODLE_ALIASES[k.replace(/s$/, "")] ?? (k.replace(/s$/, "") in DOODLES ? (k.replace(/s$/, "") as DoodleName) : undefined);
}
