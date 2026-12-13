import { buildDiagram, coerceDiagram } from "./diagram";
import { buildIllustration, coerceIllustration } from "./illustration";
import { buildSketchnote, coerceSketchnote } from "./sketchnote";

/**
 * The drawing builders behind one function, so the .NET backend can run them (bundled into a single script by
 * `npm run build:drawing` in frontend/ and executed with Jint) when the AI draws a diagram, an illustration or illustrated
 * notes. Takes the model's raw spec as JSON and returns the built page elements as JSON: `{ variants, trailing }` for a
 * diagram or illustration, `{ rows }` for a sketchnote, or `null` when the spec can't be drawn.
 */
export function build(kind: string, specJson: string, seed: string): string {
  const raw: unknown = JSON.parse(specJson);
  switch (kind) {
    case "diagram": {
      const spec = coerceDiagram(raw);
      return JSON.stringify(spec ? buildDiagram(spec, seed) : null);
    }
    case "illustration": {
      const spec = coerceIllustration(raw);
      return JSON.stringify(spec ? buildIllustration(spec, seed) : null);
    }
    case "sketchnote": {
      const spec = coerceSketchnote(raw);
      return JSON.stringify(spec ? { rows: buildSketchnote(spec, seed) } : null);
    }
    default:
      return "null";
  }
}
