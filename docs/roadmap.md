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
- Voice notes through Fish Audio (not yet tested end to end: the Fish account needs API credit).
- Scheduled tasks with a background scheduler, Run now, run history and result emails.
- Settings: profile, notification switches, appearance, plan and usage.
- Two plans with limits enforced in the backend; guests need Google to use AI.
- Paying for Pro through Stripe (test mode): checkout, customer portal, webhooks, grace period after a failed payment, and the subscription cancelled when an account is deleted.
- Docs, and 130 or so unit tests of the backend.

## Not built yet

| Item | What is missing | Notes |
| --- | --- | --- |
| **Payments in production** | Paying works in Stripe's **test mode** (sandbox) only | Activate a Stripe account, switch to live keys and a live price and webhook ([external-services.md](external-services.md#going-live-later)). Not built: a yearly plan, an in-app refund flow (refund in Stripe's dashboard), invoices inside the app (they are in Stripe's customer portal) |
| **Admin area** | `/admin` overview, revenue, users and plans are placeholders | Admins already get Pro; the pages show nothing yet |
| **Voice end-to-end test** | Needs Fish Audio API credit | |
| **Rate limiting** (per caller, per kind of call, and guest sign-ups per address; all in `appsettings.json`) | Counters are in memory per instance | Share them (for example Redis) before running several API instances. See [configuration.md](configuration.md#rate-limiting) |
| **Automated checks** | No CI, no Dockerfile, no frontend tests, no controller or integration tests | See [deployment.md](deployment.md) and [testing.md](testing.md#gaps) |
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
| **All business logic and every notebook edit live in the backend; the frontend only displays and calls the API.** | One place enforces every rule (plans, permissions, AI, scheduling, email), so nothing depends on a browser behaving, and a second client could be added later |
| **Page template visuals stay in the frontend; edits to them go through the API** (`PUT .../slots/{key}`). | The look is presentation. Only what the user changes (a renamed or hidden slot) is data |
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
