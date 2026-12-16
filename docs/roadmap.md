# Roadmap and decisions

Where the project stands, what is not done, and the decisions made so far with the reasons. Update it when a decision changes.

- [Where it stands](#where-it-stands)
- [Not built yet](#not-built-yet)
- [Open questions](#open-questions)
- [Decisions](#decisions)

## Where it stands

The app was first a Next.js app with its own database code; the logic has since moved into the .NET backend. Done:

- Notebooks, pages, elements, 15 templates, editable template slots, autosave, covers and uploads.
- Sharing by email and by link, with view and edit roles, and the invite email.
- Google and guest sign-in, a guest upgrading to Google without losing anything, admin by email, account deletion.
- The AI assistant (chat, write, Explain, documents, drawings, web and YouTube search) fully in the backend.
- Voice notes through Fish Audio.
- Scheduled tasks with a background scheduler, Run now, run history and result emails.
- Settings: profile, notification switches, appearance, plan and usage.
- Two plans with limits enforced in the backend; guests need Google to use AI.
- Paying for Pro through Stripe (test mode): checkout, customer portal, webhooks, grace period after a failed payment, and the subscription cancelled when an account is deleted.
- Docs, and about 340 unit tests of the backend.
- Realtime with SignalR: the admin's Live View and activity feed, and toasts for users when a task finishes, a notebook is shared with them or their plan changes.
- An admin dashboard ([admin-dashboard.md](admin-dashboard.md)): overview with a date range, comparison to the previous period or the same period last year, and auto-refresh; Live View and traffic of visitors; users and plan settings; real revenue from a payment ledger (collected, refunded, net per day, monthly recurring revenue); and an Integrations page to change the services' keys and models without a restart.
- Anonymous visitor tracking (no cookie) with places from IPinfo.
- Admin actions with an audit log (give Pro, make or unmake an admin, delete an account), and **templates made by admins** (a page colour and basic parts, checked by the backend), and **the 15 built-in templates as backend data**, editable and retirable like any other.
- **Docker, CI and deployment:** a Dockerfile for each app, `docker-compose.yml`, a GitHub Actions pipeline, a `/health` endpoint, optional migrate-on-start, steps for deploying the API on Railway and a Netlify file for the web app ([deployment.md](deployment.md)).
- A separate admin sign-in (`/admin/sign-in`) and an **admin demo** for visitors such as recruiters: a throwaway account that sees the admin site with emails and keys hidden and can make its own templates, but not act on other people's accounts, money or keys.

## Not built yet

| Item | What is missing | Notes |
| --- | --- | --- |
| **Payments in production** | Paying works in Stripe's **test mode** (sandbox) only | Activate a Stripe account, switch to live keys and a live price and webhook ([external-services.md](external-services.md#going-live-later)). Not built: a yearly plan, an in-app refund flow (refund in Stripe's dashboard), invoices inside the app (they are in Stripe's customer portal) |
| **Admin templates, next step** | Templates have no background image part, and a built-in can't be restored to its original look once edited | Add an image part, a *reset to original* for built-ins and a version history. Also later: suspending an account, an audit-log filter |
| **Revenue: tax split and discounts** | A ledger amount includes tax, and monthly revenue is the list price | Record the tax of each invoice separately (and report revenue before tax), take coupons off the monthly figure, and convert between currencies |
| **Rate limiting** (per caller, per kind of call, and guest sign-ups per address; all in `appsettings.json`) | Counters are in memory per instance | Share them (for example Redis) before running several API instances. See [configuration.md](configuration.md#rate-limiting) |
| **Realtime across instances** | SignalR has no backplane; notices and live lines reach only clients connected to the instance that handled the event | Add a Redis backplane before running several API instances. More notices can follow the same way (a failed payment to the admin, a comment) |
| **Automated checks** | A CI pipeline, Dockerfiles and a compose file exist; there are no frontend tests, no controller or integration tests, and the images are built but not started in CI | See [deployment.md](deployment.md#the-pipeline) and [testing.md](testing.md#gaps) |
| **Daily cap on invite emails** | None | A signed-in user can send many invites |
| **Key rotation** | Keys that were shared in chat should be replaced | See [security.md](security.md#secrets-and-keys) |

## Open questions

These are product decisions still to make:

- **Cost of frequent tasks on Free.** Settled: Free gets 10 task runs a month and Pro 250, counted per run (December 2026). A task that runs every 15 minutes simply uses its runs up and pauses until the next period, so the AI cost per Free account is capped. Still open: whether the per-run cost of the agent (search plus several model steps) means Pro's 250 is too generous.
- **A yearly price.** Pro is one monthly plan. A yearly plan can be added when payments exist.
- **The paid plan's name.** It is "Pro" in the UI and `Paid` in the code.
- **Where task-created notebooks count.** A "new notebook every run" task counts toward the notebook limit, so a Free user's daily task fails after the fifth notebook. That may be the wrong experience; an alternative is to write into one notebook.

## Decisions

The reasons behind how things are. Dates are when the decision was made.

| Decision | Why |
| --- | --- |
| **The admin demo is a real, restricted account, not a fake dataset** (December 2026). It sees the live admin site with emails and keys hidden, and can only change what it made itself. | Recruiters see the real product without a sign-up. Masking on the way out (one pipeline step) and a `FullAdmin` policy on every action that touches other people, money or keys keep real data safe; deleting the account after a day keeps the database tidy. A seeded demo dataset would show the same pages but need to be kept in step with the app |
| **All business logic and every notebook edit live in the backend; the frontend only displays and calls the API.** | One place enforces every rule (plans, permissions, AI, scheduling, email), so nothing depends on a browser behaving, and a second client could be added later |
| **All 15 built-in templates and the admin-made ones are backend data, displayed by the frontend** (December 2026). Edits to a slot go through the API (`PUT .../slots/{key}`). | The format grew (sections, spots, table columns, ellipses, connectors, light/dark colour pairs) until it could draw the built-ins; a pixel comparison of the old drawings and the data showed under 0.2% difference. One format means the AI prompt, the editor and the renderer each have a single path, and an admin can retire or restyle any template without a release. Templates are plain data (no custom SVG or HTML), so one can never run code |
| **A page points at an admin-made template by id, and a retired template keeps working where it is used.** (December 2026) | Editing a template then restyles every page that uses it, with no copies to keep in step. Retiring only stops new choices, so nobody's notebook changes under them; deleting is refused while a template is in use |
| **The admin area was read-only first, and it trusts the database, not the token, for who is an admin.** (December 2026; actions followed) | Looking was safe to ship before actions existed (and before an audit log). A token can be 7 days old, so a demoted admin must not keep access; sign-in also syncs the role both ways with `Admin:Emails` for the addresses on the list |
| **An admin made by hand is kept apart from one made by the list (`admin_granted_by_hand`).** (December 2026) | The list used to be the only source, so sign-in demoted anyone not on it, which would undo a role given from the dashboard. Remembering where the role came from lets sign-in keep applying the list to its own addresses and leave the others alone. Nobody can change their own role, so the site can't be left with no admin |
| **A Pro plan given by an admin is a date on the user, not a fake subscription.** (December 2026) | The plan rule already looks at the user (admin) and the subscription (paying); a third, dated reason fits it and ends by itself, and it can't be confused with real billing or show up in revenue |
| **Admin charts read a `usage_events` log, while limits still read `ai_usage`.** | A per-month counter cannot show per-day activity, and Pro's unlimited AI uses are not counted at all. The log is for reporting only and is written in the same statement as the counter, so the two cannot drift apart |
| **Revenue is stored as real payments, and MRR is a domain service over subscriptions, not a price times a count.** (decided and built December 2026) | A number an admin uses to run the business should come from money Stripe actually collected, with refunds and failed payments, not from a setting that can drift from the Stripe Price. Counting "paid up" in two places (C# and SQL) was a bug waiting to happen, so the rule is now one expression on `Subscription` used by both; calculating across many subscriptions is domain logic that belongs in a domain service (`RevenueCalculator`), while "is this subscription paid up" stays on the `Subscription` aggregate |
| **`Money` is a value object that can't be negative, and net revenue is a plain number.** (December 2026) | An amount and its currency travel together and an invalid one can't be made (`Money.Create`). Because money can't be negative, "collected minus refunded", which can fall below zero, is a signed `decimal` and not a `Money`. Stripe's smallest-unit amounts (cents) are converted to whole units at the edge, in the Stripe gateway, so the domain never sees cents |
| **Visitor analytics will be cookieless: a daily-rotating hash of address and browser, no raw address stored.** (December 2026) | Counting visitors and locations without a consent banner or a way to follow a person across days. Because of that the funnel follows the accounts created in a range, not individual visitors |
| **Visitor locations come from IPinfo, not MaxMind GeoLite2.** (December 2026) | The owner already had an IPinfo token and MaxMind needs a licence key and a database file to download and update. IPinfo is one HTTP call per visit (cached 24 hours, and only when a visit starts), with the free Lite service as a country-only fallback. The trade-off: the visitor's address is sent to a third party, which the privacy policy must say. Swapping provider means one class behind `IGeoLocator` |
| **Starting a visit takes a database lock on the visitor.** | The first page of a visit often sends two requests together; without the lock both made a session. `pg_advisory_xact_lock` on the visitor's hash makes the second wait and join the first's session |
| **Keys can be changed from the admin site and the database value wins over the configuration.** (December 2026) | The owner should change a key without touching a server or restarting. Falling back to the configuration when nothing is saved keeps development and deployments working exactly as before. Only keys and models of a fixed list of services are editable; a new service needs code anyway |
| **Saved keys are encrypted with a master key kept outside the database (AES-256-GCM).** | A copy of the database must not give up the keys. Each value is bound to its setting. Data Protection with a key ring in the same database was rejected for that reason. The cost: lose the master key and the saved keys must be entered again |
| **Services are singletons that rebuild themselves when a setting changes (`ReloadableProxy`), instead of scoped services.** | `SearchTools` and others hold them for the life of the app, so a scoped service would be a captive dependency. One generic wrapper replaces a hand-written wrapper per interface. Every instance reads the saved settings again every 30 seconds |
| **Defaults the services need (model names, the Gemini base address) live in `appsettings.json`, not in code.** | One place to see and change every number and name, like the plan limits. The API refuses to start without them, as it does without `Frontend:Origin` |
| **The audit log records who changed which setting, never the value, and is not tied to the user by a foreign key.** | A log of keys must not become a second place keys leak from, and the history must outlive the account |
| **A single AI provider and a single model** (Gemini, `gemini-3.5-flash-lite`). | Simplicity and cost. The model name is a setting, so changing it is one line |
| **Web search through Tavily and the YouTube API, not a cloud browser, and not Gemini's built-in search.** | Gemini's Google Search grounding needs a billed account (the free tier answered `429`); a cloud browser was heavy and costly for what it gave. Two small search APIs return titles, snippets and links the agent can cite |
| **Scheduled tasks run in a background service inside the backend.** | No outside job service and no public tunnel to run. Claims are atomic, so more than one instance is safe |
| **The drawing code is TypeScript run by the backend with Jint, not rewritten in C#.** | There is one implementation of the layouts and pen strokes. The browser only places and animates the result. A C# port would have meant keeping two copies in step |
| **A "Run now" is either a trial or a replacement for the next run.** | Running a task early must not cause a surprise second run at the scheduled time |
| **Drizzle and the database code were removed from the frontend; EF Core migrations own the schema.** | One owner of the database. The frontend has no database access |
| **Two plans: Free and Pro (€29.99 a month).** Free: 5 notebooks, 20 AI uses and 10 task runs a month. Pro: unlimited notebooks and AI, 250 task runs a month. (December 2026) | Simple to explain. The old three-plan layout (Free, Monthly, Yearly) had little to separate Monthly from Yearly. The currency is euro because the business is in Finland (`Plans:Currency`) |
| **Guests use the Free plan but need a Google account for AI, tasks and voice.** | Avoids free AI through endless guest accounts, and a guest has no email to send task results to. Everything a guest made carries over on sign-in |
| **The Free AI period is anchored on the account's creation date.** | It starts over every month for each user, with no shared reset day when everyone's allowance refills at once |
| **Scheduled tasks are limited by how many times they run each month, not by how many exist.** (changed from "how many exist", December 2026) | A task's cost is the AI it calls on every run, so the run is what to count. "2 tasks" let a Free user run a task every 15 minutes at no limit. A run on a schedule or with Run now counts the same; a failed run is given back; when runs are used up the tasks pause (turns are skipped, nothing is deleted). A separate cap on how many tasks exist (`Scheduler:MaxTasksPerUser`) only keeps the database tidy |
| **A task run counts toward the notebook limit when it creates a notebook, and runs fail with a clear reason over any limit.** | Limits mean the same everywhere. Going back to Free never deletes anything |
| **Admins (by email) get Pro for free.** | A simple way to lift limits for the owner and for testing. Admins are never sent to checkout |
| **Payments use Stripe's hosted Checkout and customer portal, not our own card form.** | No card data in our app (the least security and compliance work), and cancelling, card changes and invoices come for free. The app keeps only a copy of the subscription's status |
| **Stripe is used in test mode first, for a real demo with no real money.** (December 2026) | Stripe's sandbox is the real flow with fake money. Going live later is a change of keys and price, not of code |
| **After a failed payment, Pro stays on for a few days (`Plans:PastDueGraceDays`), then the user goes back to Free.** | Stripe retries the card for days; cutting Pro the minute a card fails would punish a customer for a temporary problem. Nothing is deleted |
| **Cancelling ends Pro at the end of the period already paid for, with no refund by the app.** | The usual subscription rule; it matches what the FAQ promises |
| **The price is in euro (`Plans:Currency`).** | The business is in Finland. The number on the pages is for display; the Stripe Price is what is charged |
| **Confirm the checkout when the user comes back, as well as listening to webhooks.** | Pro is on at once, and it works on a development machine without the Stripe CLI. Renewals and cancellations still arrive by webhook |
| **Tunable numbers (plan limits, price, task timing, rate limits) live in `appsettings.json`, and the pages read them from the API.** | One place to change a rule, no copy in the frontend to forget. Numbers that are tied to a protocol or a security bound (AI input sizes, uploads, invite counts) stay in code ([configuration.md](configuration.md#what-stays-in-code)) |
| **Rate limiting is built into the API (per user or address, per kind of call), and new guests are limited per address and in total.** | Stops a script from hammering the API or filling the database with guests. Counters are in memory, which is fine for one instance |
| **Document text is extracted in the backend (PdfPig for PDF, the XML inside the zip for Word), not in Next.js.** | It is data processing, so it follows the "backend owns the logic" rule, and it can read a notebook's stored file directly after the same access check. PDF pages drawn as pictures for scanned files stay in the browser because that is rendering |
| **Unexpected errors are answered in one place as problem+json (RFC 9457), with a `reference` that matches the server log.** | Users get a safe message, never a stack trace, and a report can be matched to the log. Expected failures stay as `Result` messages |
| **Account deletion removes everything, with no export.** | A clear, final rule. Each notebook can already be exported as PDF or PNG |
| **Settings has no "rename"; notifications are two switches** (shared notebooks, task results) **saved in the backend.** | The name comes from Google. A per-task email switch already exists, so the account-level one is a master switch |
| **Email is best effort, and sending never blocks the action.** | An invite or a task run must not fail because a mail provider is down |
