# Frontend

The Next.js app in `frontend/`. It shows data from the backend and sends the user's actions to it; it decides no business rule (see [architecture.md](architecture.md)).

- [Stack](#stack)
- [Routes](#routes)
- [Talking to the backend](#talking-to-the-backend)
- [Sessions and auth](#sessions-and-auth)
- [Where things live](#where-things-live)
- [The notebook workspace](#the-notebook-workspace)
- [Other client features](#other-client-features)
- [Styling and UI kit](#styling-and-ui-kit)
- [Environment](#environment)
- [Working on it](#working-on-it)

## Stack

Next.js 16 (App Router) and React 19 in TypeScript; Tailwind CSS 4; shadcn components built on Base UI; `lucide-react` icons; `zod` for input checks; `next-themes` for light and dark (patched with `patch-package`, see `frontend/patches`). Fonts: Geist (UI), Caveat (the handwriting default), Patrick Hand, Lora, Geist Mono.

Server code runs in Node and calls the backend over HTTPS, which is why local development needs the exported dev certificate (see [setup.md](setup.md#6-configure-and-run-the-frontend)).

## Routes

| Route | What it is |
| --- | --- |
| `/` | Landing page. The header shows **Sign in** for a signed-out visitor, and **Open notebooks** plus the account menu for a signed-in one |
| `/sign-in`, `/sign-up` | Google sign-in and "Continue as guest", with a small link to the admin tour |
| `/admin/sign-in` | Admin sign-in: Continue with Google (admin accounts only) and **Explore the admin demo** (shown when the backend says it is on, `GET /api/auth/options`) |
| `/shared/[id]` | What a signed-out visitor opening an invite link sees: the notebook's name and a sign-in button |
| `/auth/callback` | Receives the token after Google sign-in and starts the session |
| `/dashboard` | The notebook shelf (own and shared), search, create |
| `/dashboard/tasks`, `/dashboard/tasks/[id]` | Scheduled tasks and one task's runs |
| `/dashboard/history` | Run history of every task |
| `/dashboard/pricing` | Plans and the FAQ |
| `/dashboard/settings/...` | Profile, Appearance, Notifications, Plan and billing |
| `/notebooks/[id]` | The workspace |
| `/admin`, `/admin/live`, `/admin/traffic`, `/admin/users`, `/admin/users/[id]`, `/admin/revenue`, `/admin/plans`, `/admin/templates`, `/admin/templates/new`, `/admin/templates/[id]`, `/admin/integrations`, `/admin/audit` | The admin dashboard ([admin-dashboard.md](admin-dashboard.md)): overview with a date range and comparison, the Live View of visitors (map, page views per minute, behaviour), traffic (visits, funnel, top pages, referrers, places), users (with the actions on a user's page), revenue, plan settings, the template editor, the editor for the outside services' keys and models, and the audit log. The layout calls `requireAdmin()`, which asks the backend whether the user is an admin and redirects everyone else |

**Route handlers** (`app/api`) exist only for what a server component or action cannot do well (streams and binary data):

| Handler | Does |
| --- | --- |
| `POST /api/agent` | Forwards a chat message to the backend and passes the event stream straight through |
| `POST /api/agent/explain` | Forwards an Explain request |
| `POST /api/agent/document` | Forwards a PDF, Word or text file (or the key of a notebook file) to the backend, which extracts the text |
| `GET /api/assets?key=` | Asks the backend whether the user may read a notebook file, then redirects to a signed URL (`inline=1` streams the bytes so the exporter can read images) |
| `POST /api/voice/session`, `POST /api/voice/transcribe` | Starts a voice session and forwards phrases |
| `POST /api/auth/session` | Turns the backend's JWT into the session cookie |

The AI and voice handlers do not count AI uses or check plans; the backend does, and they only translate its answers: `402` becomes `{ error, limit: "ai" }`, which the UI answers by pausing AI and offering an upgrade.

`proxy.ts` runs before `/dashboard/*` and `/notebooks/*`: with no session cookie, a notebook link goes to `/shared/[id]` and everything else to `/sign-in?next=…`.

## Talking to the backend

- **Reads** are server-only functions (`import "server-only"`) in `lib/*/service.ts` and `lib/notebooks/queries.ts`. Pages call them directly.
- **Changes** are server actions (`"use server"`) in `lib/*/actions.ts`. An action checks the user is signed in, validates input with zod, calls the backend, and revalidates the page. It returns `{ ok: true, … }` or `{ ok: false, error }`, never throws a raw error at the user.
- **`backendApi(path, init)`** in `lib/notebooks/api.ts` adds the session as a `Bearer` token and throws a `BackendApiError` with the backend's user-safe message (and the status) on a failed response. `backendApiOrNull` turns a 404 or 403 into `null`.
- **Enums:** the backend sends PascalCase (`"ContentPlan"`, `"Edit"`); the UI uses kebab-case and lowercase (`"content-plan"`, `"edit"`). The converters (`toApiTemplate`, `fromApiTemplate`...) live in `lib/notebooks/api.ts` and are used only at this boundary (an admin-made template is `Blank` plus a `customTemplateId` on the wire and `custom:<id>` in the UI).

Per area:

| Area | Folder | Reads | Changes |
| --- | --- | --- | --- |
| Notebooks | `lib/notebooks` | `queries.ts` | `actions.ts`, `content-actions.ts`, `share-actions.ts` |
| Scheduled tasks | `lib/scheduler` | `service.ts` | `actions.ts` |
| Settings | `lib/settings` | `service.ts` | `actions.ts` |
| Plans and usage | `lib/billing` | `service.ts` | `actions.ts` (start checkout, billing portal, confirm) |
| Admin dashboard | `lib/admin` | `service.ts` | `actions.ts` (integrations only); `range.ts` and `format.ts` hold the date-range and number helpers |

## Sessions and auth

- After sign-in the backend's JWT is stored in an HTTP-only cookie, `an_session`, for 7 days (`lib/auth/session.ts`).
- `getCurrentUser()` decodes the token **without calling the backend** (id, email, name, picture, role, account type). An expired token counts as signed out. `requireUser(next)` redirects to sign-in when there is no user.
- A guest keeps a guest token in `localStorage` (`an_guest_token`) so the same guest can return; "Sign in with Google" sends it along so the guest becomes the Google account.
- `requireAdmin()` (`lib/admin/service.ts`) sends a signed-out visitor to `/admin/sign-in` and a non-admin to `/dashboard`, and returns the account. The admin layout puts `DemoProvider` around the pages when it is the demo account, so `useIsDemo()` can disable what the backend would refuse (user actions, Stripe sync, saving or testing keys, offering a template, with the message `Disabled in the demo.`), and shows `DemoBanner` with *Exit demo*.
- `AccountProvider` tells client components whether the visitor is a guest. `BillingProvider` hands them the plan and usage and opens the upgrade or sign-in dialog.

The token is not revocable: sign-out just deletes the cookie.

## Where things live

```text
app/                     routes (see above), globals.css, root layout
components/
  ui/                    the design-system primitives (button, dialog, switch...)
  workspace/             the notebook editor (see below)
  shelf/                 dashboard notebook cards, search, user menu
  dashboard/             dashboard tabs, account context
  scheduler/             task form, run list, run-now dialog
  settings/              settings sections, plan card, usage meter, account controls
  billing/               plan cards, upgrade dialog, AI-limit notice, the FAQ
  admin/                 the admin dashboard's parts: stat cards, date-range picker, charts, funnel, Live View map, integration cards
  analytics/             VisitTracker, mounted in the root layout
  realtime/              UserRealtime: toasts (and a refresh on the dashboard) for the user's own notices
  landing/               landing page sections
  notebooks/             create-notebook dialog, template previews, covers
  templates/             admin-made templates: the SVG renderer, a preview card and the context that tells pickers which are offered
  auth/                  Google button, guest button, sign-in form
lib/
  notebooks/             backend client, element types, templates catalogue, ink, markdown, link previews
  scheduler/             backend client, cron helpers, UI types
  settings/              backend client for the account
  billing/               plan copy and the entitlements type and client
  realtime/              `useHub` (a SignalR connection with tickets, reconnecting and a status) and the notice type
  auth/                  session cookie, JWT decoding, constants
  agent/                 the chat's wire protocol (events and ops)
hooks/                   small React hooks
patches/                 patch-package fixes for node_modules
proxy.ts                 sign-in redirect
```

## The notebook workspace

`components/workspace/notebook-workspace.tsx` is the editor. The main parts:

| Part | Job |
| --- | --- |
| `use-notebook-doc.ts` | The open notebook's pages and elements in memory, with undo and redo. Every change goes through `update`; continuous gestures (drag, resize, typing) take one checkpoint and then update without recording each frame |
| `use-autosave.ts` | Saves a moment after edits stop, or every few seconds during a long edit, sending only what changed since the last successful save (`POST /api/notebooks/{id}/content`) |
| `page-surface.tsx`, `template-zones.ts` | Draws a page's paper (816 × 1056 px, US Letter at 96 dpi) from the template the backend sends. **Every template, built-in or admin-made, is data**: `components/templates/custom-paper.tsx` (`CustomPaper`) draws its parts and slots as SVG, and `lib/notebooks/templates.ts` (`indexTemplates`, `templateFor`) finds a template by id or built-in key (`cornell`; an admin-made one is `custom:<id>`). `CustomTemplatesProvider` holds the list for the whole app and `lib/notebooks/template-guides.ts` (`guideFor`, `setCustomTemplates`) gives the placement code one answer for every template. A section's place is stated as numbers and worked out in `components/workspace/custom-zones.ts` (nothing is measured from a hidden render). Colours go through `paper-colors.ts` (CSS `light-dark()`); text written on a paper follows the paper's brightness (`paper-light` / `paper-dark` switch the `dark:` variant in `globals.css`). Slot edits (rename, hide, drag) are saved through the backend (`slot-editing.ts`) |
| `page-canvas.tsx`, `elements/` | Positions and renders elements (text, list, table, code, equation, ink, link, image, file, shape, sticky) |
| `agent/` | The chat panel (`agent-panel.tsx`), the stream reader (`use-agent-chat.ts`), and `apply-ops.ts`, which applies the backend's ops as a preview waiting for Keep or Discard |
| `ai-cursor/` | Select something on the page and ask the AI about it, or Explain it as a note |
| `voice/` | Records speech and sends the phrases (below) |
| `share/` | The share dialog (invites, link access) |
| `export/` | Exports pages as PDF or PNG in the browser (`modern-screenshot`, `jspdf`, `jszip`) |

Element types and their data live in `lib/notebooks/elements.ts` (a zod schema per type). The backend stores an element's data as JSON text and the AI's output goes through the same shapes, so **a change to an element's shape touches the frontend, the backend's tool validation and the drawing engine** (see [drawing-engine.md](drawing-engine.md)).

## Other client features

- **Voice notes** (`components/workspace/voice`): the microphone is read in the browser, speech is detected locally, and only spoken phrases are encoded as 16 kHz mono WAV (about 20 seconds at most) and sent. `voice-session.ts` starts a session (which uses one AI use) and sends phrases with its token; `voice-writer.ts` writes the transcript onto the page.
- **Link previews:** link elements get their title and image by a server-side fetch (`lib/notebooks/link-preview.ts`), loaded when a notebook opens and after a task adds links.
- **Plans and usage UI:** `lib/billing/plans.ts` holds the `Entitlements` type and builds the plan cards, FAQ and one-line summaries from the numbers the backend sends (`GET /api/plans`, and `plans` inside `/api/users/me/entitlements`); no limit is written in the frontend. Whether upgrading is possible comes from `plans.paymentsEnabled`.
- **Paying:** `lib/billing/actions.ts` (server actions) asks the backend for Stripe's page; `components/billing/use-billing-redirect.ts` sends the browser there ("Get Pro", "Upgrade", "Manage billing"). When Stripe sends the user back to Settings → Billing, `components/billing/checkout-return.tsx` confirms the checkout with the backend and refreshes. `components/settings/plan-card.tsx` shows the subscription ("Renews on…", "Ends on…", "Your last payment didn't go through").

## Styling and UI kit

- Tailwind CSS 4 with design tokens in `app/globals.css` (colours such as `brand`, `brand-accent`; light and dark).
- Components in `components/ui` follow shadcn's pattern on Base UI primitives; `components.json` configures the shadcn CLI.
- Use `cn()` from `lib/utils` to merge classes.
- Icons come from `lucide-react`; pass `data-icon="inline-start"` or `inline-end` inside a `Button` so spacing is right.
- Notifications use the toast in `components/ui/toast`.

## Environment

One variable is needed: `NEXT_PUBLIC_API_URL`, the backend's public address (the browser uses it, and the server too unless `BACKEND_URL` is set). It is compiled into the browser bundle, so a change needs a new build. Nothing secret lives in the frontend.

| Where it runs | Where the value comes from |
| --- | --- |
| Local (`npm run dev`) | `frontend/.env` (copy `.env.example`): `https://localhost:7238`, your own backend. `npm run dev` also sets `NODE_EXTRA_CA_CERTS` for the local certificate |
| Netlify | `frontend/netlify.toml`: the Railway address. A variable set in Netlify's own settings wins over the file |
| Docker | The `NEXT_PUBLIC_API_URL` build argument (`docker-compose.yml` uses `API_PUBLIC_URL`), plus `BACKEND_URL` for the server |

`.env` is not in git, so it never reaches a build. A local frontend may use either backend: your own (`https://localhost:7238`) or the deployed one, because the API allows `http://localhost:3000` (`Frontend:AllowedOrigins`, see [configuration.md](configuration.md#frontend-addresses)) and a Google sign-in returns to the site it started from. Switch by commenting one `NEXT_PUBLIC_API_URL` line in `.env` and restarting `npm run dev`.

## Working on it

| Command (in `frontend/`) | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 3000 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run build` | Production build |
| `npm run build:drawing` | Rebuild the drawing script the backend embeds. **Run it after changing** `lib/notebooks/elements.ts`, `ink.ts` or `ids.ts`, or anything in `backend/drawing-engine/src`, and commit the result |

Before you commit: `npm run typecheck` and `npm run lint` should both be clean.

Next.js 16 differs from older versions in places. `frontend/AGENTS.md` (written by `next dev`) points at the version's own documentation in `node_modules/next/dist/docs/`; check it before relying on memory.
