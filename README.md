# Kai NoteBook

A digital notebook with a built-in AI agent. The agent answers questions, writes on your pages, draws diagrams, searches the web and YouTube, and runs tasks on a schedule while you are away.

The app is two parts: a **.NET 10 backend** that owns all the logic and data, and a **Next.js 16 frontend** that shows it.

## Features

- **Notebook workspace:** text, sticky notes, lists, tables, code, equations, shapes, links, images, files and pen drawing, on pages that never run out.
- **15 page templates:** planners, Cornell notes, research, project plans and more. Template slots can be renamed, hidden and moved.
- **AI assistant:** _chat_ mode answers questions; _write_ mode edits the page.
- **AI drawing:** hand-drawn diagrams, labelled illustrations and full illustrated note pages.
- **AI cursor:** select anything on a page, then explain it or ask about it.
- **Documents:** attach a PDF, Word or text file (up to 5 MB) and ask about it.
- **Web and YouTube search:** the agent looks things up live and writes the links into your notebook.
- **Scheduled tasks:** the agent works at set times, saves the result into a notebook and emails you when it finishes.
- **Voice notes:** speech becomes text on the page.
- **Sharing and export:** invite people by email or share a link as view or edit, and export pages as PDF or PNG.
- **Plans:** Free (5 notebooks, 20 AI uses and 10 scheduled task runs a month) and Pro at €29.99 a month (unlimited notebooks and AI, 250 task runs a month). The numbers are settings. You can pay for Pro through Stripe in test mode (no real money).
- **Guests and Google:** start as a guest with no sign-up; AI, tasks and voice notes need a Google account, and everything a guest made carries over when they sign in.

The rules behind these are in [docs/business-logic.md](docs/business-logic.md).

## Quick start

You need the .NET 10 SDK, Node.js 20.9 or newer, a PostgreSQL database and a Google OAuth client. Everything else (AI, search, voice, email, file storage) is optional.

1. Put your settings in the backend's user secrets and create the tables.
2. Run the backend: `dotnet run --launch-profile https --project backend/src/KaiNoteBook.Api`
3. In `frontend/`: `npm ci`, copy `.env.example` to `.env`, then `npm run dev`.
4. Open <http://localhost:3000>.

The full steps, with every setting, are in [docs/setup.md](docs/setup.md).

## Tech stack

| Part | Tool |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn, Base UI |
| Backend | .NET 10, ASP.NET Core, MediatR, Entity Framework Core |
| Database | PostgreSQL |
| Sign-in | Google OAuth, then a JWT for the session |
| AI | Google Gemini (OpenAI-compatible API) |
| Web and video search | Tavily, YouTube Data API |
| Speech to text | Fish Audio |
| Email | SendGrid |
| File storage | Any S3-compatible bucket (signed URLs) |
| Drawing | TypeScript drawing code run inside the backend with Jint |
| Background work | A hosted service in the backend |
| Payments | Stripe (planned) |

Details on each outside service: [docs/external-services.md](docs/external-services.md).

## How it fits together

```text
Browser ──► Next.js frontend ──► .NET backend ──► PostgreSQL
              (UI only)             (all logic)  ├─► Gemini · Tavily · YouTube
                                                 ├─► Fish Audio · SendGrid
                                                 └─► S3 storage (browser uploads directly, with signed URLs)
```

- **The backend owns every rule and every edit.** Plan limits, permissions, AI, scheduling and email are enforced there. The frontend never decides them; it displays results and calls the API.
- **The frontend keeps only what is visual:** the look of page templates, the editor, animations and the pages' layout. User edits to a template are saved through the API.
- **Sessions:** the backend issues a JWT after Google or guest sign-in; the frontend keeps it in an HTTP-only cookie and sends it with each call. Server components and route handlers call the backend on the user's behalf.
- **Backend layers** (Clean Architecture): `Domain` has the entities and rules and depends on nothing; `Application` has the use cases (commands and queries sent through MediatR) and the interfaces for outside things; `Infrastructure` implements those interfaces (EF Core, Gemini, SendGrid, S3...); `Api` is the thin HTTP layer.

## How an AI request works

1. The browser sends your message to the frontend's route, which forwards it with your login to `POST /api/ai/chat`.
2. The backend loads the notebook and page itself, checks you may read it, checks you are signed in with Google, and takes one AI use from your plan.
3. It builds the prompt from the page and sends it to Gemini, with only the tools that fit the request.
4. The model answers or calls tools: add an element, draw a diagram, search the web. The backend runs each tool and checks it.
5. The reply streams back as text and page changes, which the browser shows and applies.

A scheduled task runs the same loop on its own, and saves what the agent wrote. More in [docs/business-logic.md](docs/business-logic.md#6-the-ai-assistant).

## Project structure

```text
KaiNotebook/
├── README.md
├── docs/                              Documentation (start at docs/index.md)
│
├── backend/
│   ├── KaiNoteBook.sln
│   ├── src/
│   │   ├── KaiNoteBook.Domain/        Entities and rules, no dependencies
│   │   │   ├── Common/                Entity, Result, DomainException, Email
│   │   │   ├── Users/                 User, roles, account type
│   │   │   ├── Notebooks/             Notebook, Page, Element, templates, sharing
│   │   │   ├── Scheduling/            ScheduledTask, TaskRun
│   │   │   └── Billing/               Plan
│   │   ├── KaiNoteBook.Application/   Use cases and interfaces
│   │   │   ├── Commands/  Queries/    MediatR handlers, by area
│   │   │   ├── Ai/                    Agent loop, tools, prompts, search tools
│   │   │   ├── Drawing/               Runs the drawing engine (Jint)
│   │   │   ├── Scheduling/            Task runner, layout, cron rules
│   │   │   ├── Billing/               Plan limits and entitlement checks
│   │   │   ├── EventHandlers/        Reactions to domain events (emails, file cleanup)
│   │   │   └── Common/                Interfaces, DTOs, error messages
│   │   ├── KaiNoteBook.Infrastructure/
│   │   │   ├── Persistence/           DbContext, mappings, migrations
│   │   │   ├── ExternalServices/      Ai, Search, Speech, Emailing, Storage
│   │   │   ├── Identity/              JWT and voice-session tokens
│   │   │   └── Scheduling/            Background service that starts tasks
│   │   └── KaiNoteBook.Api/           Controllers, authentication, Program.cs
│   ├── tests/
│   │   ├── KaiNoteBook.Application.UnitTests/
│   │   └── KaiNoteBook.Domain.UnitTests/
│   └── drawing-engine/               TypeScript source of the drawing code
│
└── frontend/
    ├── app/
    │   ├── page.tsx                   Landing page
    │   ├── (auth)/                    Sign-in, shared-notebook sign-in
    │   ├── (user)/dashboard/          Notebooks, tasks, history, pricing, settings
    │   ├── (user)/notebooks/[id]/     The notebook workspace
    │   ├── (admin)/admin/             Admin area (read-only): overview, users, revenue, plans
    │   ├── auth/callback/             Receives the sign-in token
    │   └── api/                       Thin routes: agent, voice, assets, session
    ├── components/                    ui/, workspace/, scheduler/, billing/, settings/ ...
    ├── lib/                           Clients for the backend (notebooks, scheduler, billing, auth)
    └── proxy.ts                       Sends signed-out visitors to sign-in
```

## Documentation

All the docs are in [docs/](docs/index.md).

| Page | Read it to |
| --- | --- |
| [docs/setup.md](docs/setup.md) | Install, configure, run and test |
| [docs/architecture.md](docs/architecture.md) | Understand how the code is organised |
| [docs/business-logic.md](docs/business-logic.md) | Learn the product's rules: accounts, plans, sharing, AI, tasks, email |
| [docs/configuration.md](docs/configuration.md) | Change plan limits, task timing and rate limits (all in `appsettings.json`) |
| [docs/external-services.md](docs/external-services.md) | Set up every outside service |
| [docs/api-reference.md](docs/api-reference.md) | Find an endpoint |
| [docs/database.md](docs/database.md) | See the tables and migrations |
| [docs/ai-agent.md](docs/ai-agent.md) | Understand the AI's prompt, tools and loop |
| [docs/frontend.md](docs/frontend.md) | Find your way around the Next.js app |
| [docs/drawing-engine.md](docs/drawing-engine.md) | Work on the AI's drawings |
| [docs/testing.md](docs/testing.md) | Run and write tests |
| [docs/security.md](docs/security.md) | See how the app is protected |
| [docs/deployment.md](docs/deployment.md) | Put the app on a server |
| [docs/roadmap.md](docs/roadmap.md) | See what is built, what is not, and why |
| [docs/glossary.md](docs/glossary.md) | Look up a word |

## Commands

| Where | Command | What it does |
| --- | --- | --- |
| `backend/` | `dotnet test` | Run the unit tests |
| `frontend/` | `npm run dev` | Start the development server |
| `frontend/` | `npm run build` | Build for production |
| `frontend/` | `npm run lint` | Check code style |
| `frontend/` | `npm run typecheck` | Check TypeScript types |
| `frontend/` | `npm run build:drawing` | Rebuild the drawing script the backend embeds |

## Security

Never commit a key. Backend secrets live in user secrets (development) or environment variables (production). The frontend only holds public addresses; only variables that start with `NEXT_PUBLIC_` reach the browser. See [Handling secrets](docs/external-services.md#handling-secrets).
