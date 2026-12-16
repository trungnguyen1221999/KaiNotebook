# Testing

What is tested, how, and how to run it.

- [What exists](#what-exists)
- [Running the tests](#running-the-tests)
- [How the tests are written](#how-the-tests-are-written)
- [What to test when you change something](#what-to-test-when-you-change-something)
- [Checking things by hand](#checking-things-by-hand)
- [Gaps](#gaps)

## What exists

| Where | Kind | Notes |
| --- | --- | --- |
| `backend/tests/KaiNoteBook.Application.UnitTests` | xUnit unit tests of the Application layer, and of the parts of Infrastructure with no database or network (encryption, the reloading wrapper, the settings keys) | About 340 tests. Use fakes for the database and every outside service |
| `backend/tests/KaiNoteBook.Domain.UnitTests` | xUnit | Empty so far; `dotnet test` reports "No test is available" for it, which is expected |
| `frontend/` | none | No test runner is set up. `npm run typecheck` and `npm run lint` are the automatic checks |

There are no integration tests that start the API or touch a real database; the real database and providers are checked by hand (see [below](#checking-things-by-hand)).

What the unit tests cover, by folder (`tests/KaiNoteBook.Application.UnitTests`):

| Folder | Covers |
| --- | --- |
| `Billing/` | Plan limits, the free period's monthly anniversary, notebook limits, task runs (reserve, give back, limit, task cap), runs failing over the limit; and money (`Money` and the price's monthly equivalent, the payment ledger on a subscription: idempotent invoices, failed then paid, refunds, `RevenueCalculator` totals, per day and monthly recurring revenue, the one "paid up" rule against its query form, webhooks and checkout writing the ledger) |
| `Commands/` | Uploads and covers (types, sizes, ownership of keys), creating notebooks, template slots, voice sessions and transcription, deleting an account, changing integrations (checks, masking, resetting, the audit log, no master key), and the admin actions (giving and taking back Pro, the admin role by hand and from the list, deleting another account, what is and isn't logged) |
| `Common/` | `NotebookAccess`: owner, invite and link access, the strongest wins |
| `Demo/` | The admin demo: an email masked to its first letter and domain; the users list, a user's page, the audit log, the integrations (keys as dots, an address setting masked) and the revenue page hidden for the demo and untouched for anyone else; starting a demo (off, over the limit, a throwaway account with no email or way back in); what the demo may do to templates (its own drafts only, never a built-in, someone else's or one on offer, no publishing, a cap on how many); no role change to or from the demo; and the cleanup deleting expired demo accounts with their templates and nothing else |
| `Templates/` | Admin-made templates: each kind of part made through `Create` and every range refused with a message, the sections (each kind, ids, labels, size, hours/weekdays/days keys, reading back from stored JSON and a template saved before sections existed, duplicates and limits), the spec (background, 100 parts, colour pairs, connectors, spots and table columns), what the AI is told about a template's sections (made or written by the admin), a template's draft and version rules (a changed section is a new look), the 15 built-ins (every one valid and drawn from data, stable ids, seeded once, refused deletion, a retired one still working where used, usage counts including enum matches), slots, starting a notebook or giving pages a template (offered only; a retired one stays on the pages that have it), the content carrying the templates it uses, the admin's make, change, publish and delete (each logged, nothing saved or logged when refused, none deleted while in use), and who sees which templates |
| `Queries/` | The AI chat (stream, access, input limits, tools, drawing, search, AI-use accounting), Explain, the invite preview, the admin queries (overview ranges, users filters, revenue, settings), visitor tracking rules (pages, referrers, robots) and the live and traffic reports, and the sign-in admin role sync |
| `EventHandlers/` | The invite email (including a recipient who turned them off) and file cleanup after a notebook is deleted |
| `Scheduling/` | Creating and editing tasks, cron rules, run now, a run's whole path (writing, failing, cleaning up), emails, layout |
| `Drawing/` | The drawing engine running in Jint |
| `Infrastructure/` | AES-GCM encryption of saved keys (round trip, a value moved to another setting or read with another key is refused), the reloading wrapper (follows the settings, passes on exceptions, builds once under concurrency), and that the integrations catalog's keys are the keys the services read |

## Running the tests

```bash
dotnet test backend/KaiNoteBook.sln
```

Faster, only the Application tests:

```bash
dotnet test backend/tests/KaiNoteBook.Application.UnitTests
```

One class or one test:

```bash
dotnet test backend/tests/KaiNoteBook.Application.UnitTests --filter "FullyQualifiedName~ChatWithNotebookTests"
dotnet test backend/tests/KaiNoteBook.Application.UnitTests --filter "FullyQualifiedName~A_guest_must_sign_in"
```

A running API locks its output files and can make a build fail; stop it first if you build the whole solution. Running only the test project is fine while the API runs.

Frontend:

```bash
cd frontend
npm run typecheck
npm run lint
```

## How the tests are written

- **Names say what happens:** `A_free_user_cannot_create_a_sixth_notebook_but_an_admin_can`. A test checks one behaviour, possibly with a few related assertions.
- **Arrange, act, assert** with a blank line between each part. Build the data with the real entities and factories (`User.CreateFromGoogle`, `Notebook.Create`, `ScheduledTask.Create`), not mocks.
- **Handlers are constructed directly** with fakes, so a test is a plain method call.

The fakes are in `TestDoubles/Fakes.cs`:

| Fake | Stands in for | Useful members |
| --- | --- | --- |
| `FakeRepository<T>` | `IRepository<T>` | `Items`; evaluates a specification's filter in memory |
| `FakeUnitOfWork` | `IUnitOfWork` | `Saves` |
| `FakeAiClient` | `IAiClient` | `Turns` (scripted model turns: text, tool calls, failures), `Reply` (for Explain), `IsConfigured`, `Chats` and `LastChat` (what it was sent) |
| `FakeSearch` | web and video search | `Result`, `IsConfigured` |
| `FakeFileStorage` | `IFileStorage` | `Files`, `DeletedKeys`, `DeletedPrefixes`, `FailDeletes` |
| `FakeSpeechToText`, `FakeVoiceSessionTokens` | speech and voice tokens | the transcript and the token status |
| `RecordingEmailSender` | `IEmailSender` | `TaskRuns`, `Fail` |
| `FakeAiUsageStore` | `IAiUsageStore` | `TotalUsed` |
| `TestEntitlements` | `EntitlementService` | `For(user, notebooks, tasks, usage)` builds one over fakes; `GoogleUser()` makes a Google user |

A handler that needs the signed-in user needs that user **to exist in the fake repository**, because the plan checks look the user up. Use `TestEntitlements.GoogleUser()` and its `Id` rather than a random `Guid`.

## What to test when you change something

| You change | Test |
| --- | --- |
| A plan limit or who is stopped | `Billing/EntitlementTests.cs`, plus the use case that enforces it |
| A rule on who may do what to a notebook | `Common/NotebookAccessTests.cs` and the handler's tests |
| The AI prompt, tools or loop | `Queries/ChatWithNotebookTests.cs` (script the model with `FakeAiClient.Turns`) |
| A scheduled task rule or the runner | `Scheduling/ScheduledTaskTests.cs` |
| An email rule | `EventHandlers/NotebookShareCreatedEventHandlerTests.cs` or the task email test |
| The drawing engine's TypeScript | `Drawing/DrawingEngineTests.cs`, after `npm run build:drawing` |

Add a test for behaviour you add or fix, with a few focused cases that would fail without the change. Do not test constants, trivial getters or framework behaviour.

## Checking things by hand

Some behaviour only shows up against the real thing. Checks that have been useful:

- **A guest through the API.** `POST /api/auth/guest` with the body `null` returns a token. Call endpoints with `Authorization: Bearer <token>`. A guest is on the Free plan with no Google account, so this checks the limits (5 notebooks, `402` on the sixth) and the Google-only responses (`403`).
- **Account deletion.** Make a throwaway guest, create a notebook and a task, `DELETE /api/users/me`, then check the account answers `404` and the data is gone.
- **Payments (Stripe test mode).** With the Stripe settings in place and a non-admin Google account: press *Get Pro* on the Pricing page, pay with the test card `4242 4242 4242 4242` (any future date, any CVC), and check you land on Settings → Billing with "Welcome to Pro", the plan card says Pro and "Renews on…", and the usage meters show no limit. Then *Manage billing*, cancel, and check the card says "Your subscription ends on…" (this one needs `stripe listen`). Delete the test account afterwards and check in Stripe's dashboard that the subscription is cancelled.
- **Admin actions.** As an admin open a Google test user's page (`/admin/users/{id}`). *Give Pro for free* (30 days): the user's `GET /api/users/me/entitlements` says `Paid` and `complimentary`, they get a toast if they have the app open, and the Users list with `plan=pro` includes them; *Take back* puts them on Free again and taking it back twice is harmless. *Make admin*: the user can now call `GET /api/admin/overview` (`200` instead of `403`); *Remove admin role* turns that back. Refused with a message: your own role, a guest as admin or with Pro, deleting yourself or an admin, and (when the address is on `Admin:Emails`) removing its role. *Delete this account* needs the typed email, ends a subscription first and removes the account (`404` afterwards). `/admin/audit` lists each of these, the deleted account only by id. Delete the test users afterwards.
- **Admin templates.** As an admin, open `/admin/templates` → *New template*, give it a name, add a few parts and watch the preview, then *Save as draft*. A member's `GET /api/templates` must not list it and `POST /api/notebooks` with its `customTemplateId` answers `400`; *Offer to everyone* and it appears in the member's create-notebook dialog under its category. Create a notebook from it: the first page is drawn with the template, the shelf card names it, and *Change template* on a page lists it. Edit it (the version goes up and the page changes), *Stop offering* (the page still draws, the dialog no longer lists it) and try *Delete* while a notebook uses it (the button is disabled and the API answers `400`); delete the notebook, then delete the template (`204`). Bad data (a colour like `red`, a part off the page) is answered `400` with a message. `/admin/audit` lists each step. Delete the test users and notebooks afterwards. **Sections:** add a few sections in the editor (the preview outlines them); then, on a page that uses the template, ask the AI in *Write to notebook* mode to fill it (or press *Add to notebook* on a reply with `##` headings named like the sections): the title lands in the title section, text on the lines, list entries in the rows (one per row) and one entry per card. Check that the writing is readable on the paper in both themes. The AI needs a working Gemini connection (*Test connection* on `/admin/integrations`).
- **The admin area.** Sign in with a Google email listed in `Admin:Emails` and open `/admin`. Check the date picker and its presets change the numbers and chart, the cards show the change against the previous period, Users filters and searches, and a user's page opens. As a non-admin, `/admin` must send you to `/dashboard` and `GET /api/admin/overview` must answer `403` (`401` with no token). The pages need a current browser (Chrome, Edge, Firefox or Safari from the last few years); an old Edge shows them without styles.
- **Visitor tracking.** Run the API with `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` (so a test can pretend to be a public address) and post visits: `POST /api/track` with `{"path":"/","referrer":"https://www.google.com/"}`, a normal browser `User-Agent` and `X-Forwarded-For: 1.1.1.1`. A robot's `User-Agent` and a `/admin/...` path must be ignored, every answer is `204`, and the 121st call in a minute is `429`. Then read `GET /api/admin/live` and `/api/admin/traffic` with an admin token: The visit appears with its place (Brisbane for `1.1.1.1`) and on the admin's **Live View** page (`/admin/live`: map dot, page views bar, behaviour), and several requests sent at once from one visitor make one visit. Delete the test rows afterwards (`delete from page_views; delete from visitor_sessions;`).
- **Integrations (keys without a restart).** Needs `Integrations:MasterKey` and an admin token. `GET /api/admin/integrations` lists every service with its keys masked (only the last four characters). `POST /api/admin/integrations/{id}/test` should say each configured key is accepted. Then `PUT /api/admin/integrations/stripe` with `{"values":{"Stripe:SecretKey":"sk_live_FAKEFAKEFAKE1234567890"}}`: `GET /api/admin/overview` shows `system.paymentsTestMode` become `false` at once, with no restart, the test for `stripe` says the key is rejected, and in the database `service_settings.value` is unreadable text (not the key). Reset it with `""`; everything goes back. A wrong start (`pk_...` for the Stripe key), an unknown service (`404`) and an unknown setting (`400`) must be refused. Clean up with `delete from service_settings; delete from admin_audit_log;`. In the browser, open `/admin/integrations`, change a model, Save, press *Use configuration*.
- **Realtime (SignalR).** With the API and the frontend running, open `/admin/live` as an admin: the badge says *Live · updates as it happens*. Post a visit to `/api/track` (see above): a line such as "New visitor from Brisbane, Australia" appears within a fraction of a second with no reload, and the visitor count goes up. Create a guest (`POST /api/auth/guest`): "New guest account" appears with a toast and *Sign-ups today* goes up. Stop the API: the badge changes to *Reconnecting* and then *Offline*, and the page keeps refreshing every 10 seconds; start it again and it returns to *Live* by itself. For the notices, sign in as a member in one browser and as another user in a second: sharing a notebook with the member's email must show a toast "… shared “…” with you" in the first with no reload (the member's dashboard also refreshes). Over HTTP: `POST /api/realtime/ticket` as a member returns a ticket; a WebSocket to `/hubs/live` with it is `403`, to `/hubs/me` it connects; a ticket used as a Bearer token or `access_token` on any normal endpoint is `401`.
- **The webhook by hand.** Post an event body to `/api/billing/webhook` signed with your `Stripe:WebhookSecret` (`Stripe-Signature: t=<unix time>,v1=<HMAC-SHA256 of "<t>.<body>" with the secret>`): a valid signature answers `200`, a wrong or missing one `400`.
- **Revenue (the payment ledger).** With a Stripe test key: create a test customer with a card, put a `subscriptions` row for it (`customer_id` = the customer's id, any user), subscribe it to the Pro price, and post signed events built from Stripe's own objects: `customer.subscription.created` (the subscription), `invoice.paid` (the invoice), then make a partial refund in Stripe and post `charge.refunded` (the charge). `GET /api/admin/revenue` should show the price (`29.99 EUR / Month`), monthly recurring revenue equal to it, one payment, and after the refund `refunded` and a lower `net`. Posting each event twice changes nothing; `invoice.payment_failed` adds a failed payment and no money. Clean up by cancelling or deleting the Stripe customer and deleting the `subscriptions` row (its ledger goes with it). **Sync from Stripe:** press the button on `/admin/revenue` (or `POST /api/admin/revenue/sync`) for a subscription that has no price or ledger: it fills both in, and pressing it again says "Already up to date". Then open `/admin/revenue`: the cards, the bar chart (switch Net, Collected, Refunded), the payments and the subscriptions with their prices.
- **Rate limits.** Send `POST /api/auth/guest` with the body `null` six times: the sixth answers `429` with a `Retry-After` header (default `GuestSignupPerClient`: 5 an hour per address). Restarting the API clears the counters. Delete the throwaway guests afterwards.
- **The AI-use counter under load.** The counter is one SQL statement. Run the same statement 25 times at once against a test user in the real database: exactly 20 should succeed, and deleting the user removes the counter row.
- **A scheduled task.** Create one and press **Run now**; allow about 30 seconds. Check the run history and the notebook it wrote.
- **Email.** With a SendGrid key set, invite a second address to a notebook, or run a task, and check the inbox and spam folder.

In PowerShell on Windows, use `Invoke-RestMethod`; `curl.exe` mangles JSON quoting. The development certificate is self-signed, so skip certificate validation for these calls.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and every push to `main`: it builds and tests the backend solution, runs `typecheck`, `lint` and `build` for the frontend, checks the committed drawing script is up to date and builds both Docker images ([deployment.md](deployment.md#the-pipeline)). Run the same commands before you push.

## Gaps

- No tests for controllers (status-code mapping) or for EF mappings and migrations.
- No tests for the SQL behind the admin and visitor reports, nor for `ServiceSettings` (the saved-settings store): they are checked by hand against the real database ([above](#checking-things-by-hand)).
- No tests in the Domain project.
- No frontend tests: the editor, autosave and `apply-ops` are checked by hand in the browser.
- Real provider behaviour (Gemini, SendGrid, Fish Audio, S3) is not tested automatically.
- The Docker images are built in CI but not started there, so a broken start-up is only caught by running `docker compose up` yourself.
