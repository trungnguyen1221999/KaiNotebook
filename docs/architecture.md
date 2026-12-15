# Architecture

How the code is organised and how a request travels through it. For what the product does, read [business-logic.md](business-logic.md). For the services it talks to, read [external-services.md](external-services.md).

- [The two apps](#the-two-apps)
- [Backend layers](#backend-layers)
- [Patterns the backend uses](#patterns-the-backend-uses)
- [Request flows](#request-flows)
- [Frontend in one page](#frontend-in-one-page)
- [Conventions](#conventions)

## The two apps

```text
Browser ──► Next.js frontend ──► .NET backend ──► PostgreSQL
              (UI only)             (all logic)  ├─► Gemini · Tavily · YouTube
                                                 ├─► Fish Audio · SendGrid
                                                 └─► S3 storage
Browser ─────────────────────────────────────────────► S3 storage (uploads and downloads with signed URLs)
```

The guiding rule: **the backend owns every business rule and every change to data. The frontend displays and calls.** Plan limits, permissions, AI, scheduling and email are enforced in the backend, so a rule can never be skipped by a changed browser. The frontend keeps only what is visual: the look of page templates, the editor, animations and layout.

The frontend talks to the backend in three ways:

| Way | Used for | How the user's login travels |
| --- | --- | --- |
| Server components and server actions | Reading and changing data on a page | The server reads the session cookie and sends it as a `Bearer` token |
| Next.js route handlers (`app/api/...`) | Streaming and binary things: AI chat, Explain, voice, assets | Same |
| The browser, directly | Google sign-in redirect and the guest sign-in call | None (this is how a session starts) |

## Backend layers

The backend follows Clean Architecture. Dependencies point inward: `Api → Application → Domain`, and `Infrastructure → Application → Domain`.

```text
KaiNoteBook.Api             HTTP: controllers, authentication, CORS, Program.cs
KaiNoteBook.Infrastructure  Implements the interfaces: EF Core, Gemini, SendGrid, S3, scheduler service
KaiNoteBook.Application     Use cases (MediatR), interfaces, DTOs, AI loop, scheduling logic, plan limits
KaiNoteBook.Domain          Entities, value objects, rules. Depends on nothing
```

| Layer | Holds | Must not |
| --- | --- | --- |
| **Domain** | `User`, `Notebook`, `Page`, `Element`, `NotebookShare`, `ScheduledTask`, `TaskRun`, `Subscription`, `Payment`; value objects (`Email`, `Money`, `SubscriptionPrice`, `Cover`, `Template`, `TemplateSlot`, `RunStep`); the domain service `RevenueCalculator`; the domain events; `Result`, `DomainException` | Reference any package or other project |
| **Application** | Commands and queries with their handlers, `IRepository<T>` and the interfaces for outside things, specifications, DTOs, the agent loop and tools, `EntitlementService`, `ScheduledTaskRunner`, `FlowLayout`, `CronSchedule` | Know about EF Core, HTTP or a provider's SDK |
| **Infrastructure** | `ApplicationDbContext`, entity mappings, migrations, `EfRepository<T>`, `UnitOfWork`, `AiUsageStore`, the admin and visitor stores, every `ExternalServices/*` client, the saved-settings machinery (`Settings/`), `JwtTokenGenerator`, `ScheduledTaskService` | Hold business rules |
| **Api** | One controller per area, request records, the JWT and Google setup, status-code mapping | Hold business rules; controllers only translate HTTP to a MediatR request and a `Result` back to a status |

Folder map of the interesting parts:

```text
Application/
  Commands/<Area>/   a command record and its handler, per use case that changes data
  Queries/<Area>/    a query record and its handler, per read
  Specifications/    reusable "which rows" definitions
  Ai/                AgentLoop, AgentTools, AgentWorkspace, ChatPrompt, SearchTools, DrawingIntent, skills
  Drawing/           DrawingEngine (runs the TypeScript drawing script with Jint)
  Scheduling/        ScheduledTaskRunner, FlowLayout, CronSchedule, TaskDtoFactory
  Billing/           PlanCatalog, EntitlementService
  Billing/           PlanCatalog, EntitlementService
  Integrations/      IntegrationCatalog: the services whose keys and models an admin may change
  Visitors/          VisitorRules: which visits count, how a page and a referrer are recorded
  EventHandlers/     reactions to domain events
  Common/            interfaces, DTOs (Models/), error-message constants
Infrastructure/
  Persistence/       DbContext, Configurations/ (one mapping per entity), Migrations/, the admin, visitor and audit stores
  ExternalServices/  Ai, Search, Speech, Emailing, Payments, Geo, Storage
  Settings/          ServiceSettings (saved values over the configuration), AesGcmSecretProtector, ReloadableProxy, ExternalServiceFactories, ServiceProbe
  Analytics/         the daily clean-up of old visits
  Identity/          JWT and voice-session tokens, admin-email policy, anonymous visitor ids
  Scheduling/        ScheduledTaskService (background service)
```

## Patterns the backend uses

**Use cases through MediatR.** A controller builds a command or query record and sends it. Exactly one handler runs. Handlers return a `Result` or `Result<T>`; a streaming use case (the chat) returns an `IAsyncEnumerable`.

**`Result` instead of exceptions for expected failures.** A handler returns `Result.Failure("message")` for things like "not found" or "limit reached". The message is written for the user. Controllers map messages to statuses (see [business-logic.md](business-logic.md#10-errors-and-status-codes)). Domain entities throw `DomainException` for broken invariants (an empty title); handlers catch it and turn it into a failed `Result`. Anything unexpected that still escapes is answered once, by `GlobalExceptionHandler` in the Api project, as problem+json with a safe message and a log reference.

**Repositories and specifications.** `IRepository<T>` is generic: find by id, find or list by a *specification*, add, remove. A specification (`BaseSpecification<T>`) bundles a filter expression, includes, ordering and paging, for example `NotebooksByOwnerSpecification`. This keeps queries out of handlers and EF out of Application.

**Unit of work.** Handlers add or change entities through repositories and call `IUnitOfWork.SaveChangesAsync` once. Nothing is saved before that.

**Domain events.** An entity records an event (`NotebookShareCreatedEvent`, `NotebookDeletedEvent`) when something happens that other parts should react to. `UnitOfWork` saves, and **then** dispatches the events to MediatR notification handlers (`EventHandlers/`). So handlers run after the change is committed; they are best effort (send the invite email, delete uploaded files) and a failure is logged, never rolled back.

**Optional services are replaced, not branched.** Every optional outside service has a `NotConfigured...` or `NoOp...` implementation chosen when it is built, so code never asks "is Gemini set up?" except through `IsConfigured` flags where the message matters. **Services follow the settings.** The AI, search, voice, payments and location services are singletons made by `ExternalServiceFactories` from `IServiceSettings` (the admin's saved values over the configuration) and wrapped in a `ReloadableProxy`, which builds a new instance when a setting changes: that is how an admin changes a key with no restart, and why long-lived classes like `SearchTools` can hold them. See [external-services.md](external-services.md#adding-a-new-service) and [admin-dashboard.md](admin-dashboard.md#integrations-keys-and-models).

**Aggregates.** `Notebook` is the root of the notebook aggregate: its `Page`s and `NotebookShare`s exist only through it, and a `Page`'s `Element`s only through the page. `ScheduledTask` is the root of the task aggregate: its `TaskRun`s exist only through it. `User` and `Subscription` are separate roots; a subscription points at the user by id. The rule, enforced by the code: **a dependent entity cannot be created directly.** Its factory is `internal` to the Domain project and only the root's method calls it (`notebook.AddPage`, `notebook.InviteByEmail`, `page.AddElement`, `task.QueueRun`, `task.StartRun`), so nothing outside the Domain can make one that breaks the root's rules. Pages and runs are still loaded and saved through their own repository, and are related to their parent by a foreign key so deleting the parent cascades in the database.

**Atomic SQL where concurrency matters.** The AI-use counter (`AiUsageStore`) and the scheduler's claim of a due task are single SQL statements, so concurrent requests or instances cannot overspend or double-run.

## Request flows

### Signing in with Google

```text
Browser → GET /api/auth/google/login?guestToken=…&next=…   (backend)
        → Google consent → backend GET /api/auth/google/callback
          SignInWithGoogleCommand: known account | upgrade the guest | create
          issue JWT → redirect to Frontend:CallbackUrl?token=…
Frontend /auth/callback → POST /api/auth/session → sets the an_session cookie (HTTP-only)
```

### Opening a notebook

```text
Server component (app/(user)/notebooks/[id]/page.tsx)
  → backend GET /api/notebooks/{id}           (access check → role)
  → backend GET /api/notebooks/{id}/content   (pages and elements)
  → backend GET /api/users/me/entitlements    (for the usage meters)
Client editor: use-notebook-doc (state, undo) + use-autosave
  → backend POST /api/notebooks/{id}/content  (only what changed, in one transaction)
```

### An AI chat message

```text
Editor → POST /api/agent (Next route) → POST /api/ai/chat (backend, streamed)
  ChatWithNotebookQueryHandler
    1. validate input, load notebook and page itself, check access
    2. EntitlementService.ReserveAiUseAsync (Google account? uses left?)
    3. ChatPrompt.Build (rules + the page as the backend sees it)
    4. AgentLoop: ask Gemini → run tools (AgentWorkspace edits a working copy, SearchTools, DrawingEngine)
    5. stream events: text | tool | op | error | done
  Browser applies the ops to the page (preview, then keep or discard)
```

More in [ai-agent.md](ai-agent.md).

### A scheduled task run

```text
ScheduledTaskService (every 30 s): fail stale runs → claim due tasks (atomic) → claim queued runs (max 3)
  ScheduledTaskRunner.ExecuteAsync(runId)
    checks (Google owner, task count, notebook limit) → target notebook/page
    AgentLoop with the scheduled rules → FlowLayout.Compose → write elements → save
    mark the run → send the result email (best effort) → push a notice to the owner (IUserNotifier, best effort)
```

### Realtime

```text
something happens (a visit, a sign-up, a run ends, a notebook is shared, a payment)
  the handler calls ILiveNotifier (for the admin) and/or IUserNotifier (for one user)   ← Application interfaces
    Api/Realtime: LiveViewNotifier / UserNotifier → SignalR hubs /hubs/live and /hubs/me → the browser's WebSocket
Browser: useHub() → POST /api/realtime/ticket (via the Next.js server) → WebSocket with the ticket → toast / redraw
```

The Application layer only knows the two interfaces; SignalR lives in the Api project. Sending never fails the operation that caused it. See [admin-dashboard.md](admin-dashboard.md#realtime-with-signalr) and [security.md](security.md#authentication).

## Frontend in one page

See [frontend.md](frontend.md) for details.

- Next.js App Router. Route groups: `(auth)`, `(user)` (dashboard and notebooks), `(admin)`.
- `lib/` holds the backend clients (`lib/notebooks`, `lib/scheduler`, `lib/settings`, `lib/billing`); `components/` holds the UI.
- Pages are server components that read from the backend; changes are server actions that call the backend and revalidate. Live data comes over SignalR (`lib/realtime/use-hub.ts`): the admin's Live View, and a toast plus page refresh for a user's notices (`UserRealtime`).
- `proxy.ts` sends signed-out visitors to the sign-in page.

## Conventions

- **Classic constructors in the backend.** A class with injected dependencies declares `private readonly _field` and assigns it in a constructor. Do not use C# primary constructors for these.
- **Domain objects are made through `Create`, never `new`.** A value object (`Email`, `Money`, `SubscriptionPrice`, `Cover`, `RunStep`) has a private constructor and a static `Create` that validates, so an invalid one can't exist. An entity has a private constructor too; a root is made by its own factory (`User.CreateFromGoogle`, `Subscription.Start`) and a dependent entity (`Page`, `NotebookShare`, `TaskRun`, `Payment`) has an internal one reached only through its root (`notebook.AddPage`, `subscription.RecordPayment`). Plain data carriers (commands, DTOs, domain events, the provider's notices) are ordinary records.
- **User-safe messages.** Anything in a `Result` error or a `DomainException` is shown to the user. Keep it short and never include internals.
- **Error messages are constants** in `Application/Common/*Errors.cs` (and `Domain/*/Errors`), so a controller can map them to a status and a test can assert on them.
- **Configuration keys are constants** in `Infrastructure/AppSettings.cs`.
- **One implementation of a rule.** Do not repeat a rule in the frontend. If the UI needs to know (for example to disable a button), it reads it from the backend, such as `GET /api/users/me/entitlements`.
- **Times are UTC** in the database and in the backend. Convert with `ToUniversalTime()` before writing a `DateTimeOffset`.
- **Comments only where the code needs help.** Explain why, not what.
