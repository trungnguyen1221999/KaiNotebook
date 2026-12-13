# Drawing engine

The hand-drawn diagrams, labeled illustrations and illustrated notes the AI draws. The backend runs this code (it builds the
pen strokes, labels and notes, and the chat and scheduled tasks place them on a page), so there is one implementation of
the drawing and the browser only shows the result.

- `src/` is TypeScript. `diagram.ts`, `illustration.ts`, `sketchnote.ts` and `doodles.ts` build the drawings;
  `drawing-engine.ts` is the one entry point (`build(kind, specJson, seed)`).
- It imports the page element types and the pen code from the frontend (`frontend/lib/notebooks/elements.ts`, `ink.ts`,
  `ids.ts`), which the notebook also uses, so a drawing is made of exactly the elements the notebook understands.
- It is bundled into one script, `backend/src/KaiNoteBook.Application/Drawing/drawing-engine.js`, which the backend embeds
  and runs with Jint (`DrawingEngine.cs`). **After changing anything here, run `npm run build:drawing` in `frontend/`**
  and commit the regenerated script.
- Type-check with `npx tsc -p ../backend/drawing-engine --noEmit` from `frontend/`.
