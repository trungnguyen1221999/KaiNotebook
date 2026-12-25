/**
 * Writes the sample notebooks the API embeds and stores at start (backend/src/KaiNoteBook.Application/Samples/*.json).
 *
 * Run it from frontend/ with `npm run build:sample`. Each notebook is laid out with the app's own helpers (the drawing code the AI
 * uses for diagrams and sketchnotes, and the same height estimates as the page layout), so what you see in the app is what was planned.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { build as cleanArchitecture } from "./clean-architecture";
import { build as cqrs } from "./cqrs";
import { build as ddd } from "./ddd";
import { H, extent, type Sample } from "./lib";

const samples: Sample[] = [cleanArchitecture(), cqrs(), ddd()];

// Run from frontend/, so the backend is one folder up.
const dir = resolve(process.cwd(), "../backend/src/KaiNoteBook.Application/Samples");
mkdirSync(dir, { recursive: true });
// Only the generated files go; the folder also holds the C# that reads them.
for (const file of readdirSync(dir)) if (file.endsWith(".json")) rmSync(resolve(dir, file));

for (const sample of samples) {
  console.log(`\n${sample.title}`);
  sample.pages.forEach((page, i) => {
    const e = extent(page.elements);
    const over = e.y + e.h > H;
    console.log(`  ${String(i + 1).padStart(2)} ${page.template.padEnd(7)} ${String(page.elements.length).padStart(4)} elements, bottom ${Math.round(e.y + e.h)}${over ? "  <-- runs past the page" : ""}`);
  });
  writeFileSync(resolve(dir, `${sample.key}.json`), JSON.stringify(sample) + "\n", "utf8");
}
console.log(`\nWrote ${samples.length} notebook(s) to ${dir}`);
