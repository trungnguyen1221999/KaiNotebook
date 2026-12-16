# Business logic

The rules of the product: who can do what, what each plan includes, and how the main features behave. If you change one of these rules in code, change it here too.

**Where the rules live.** Every rule on this page is enforced by the .NET backend (`backend/`). The Next.js frontend only shows things and calls the backend's API, so a rule is never checked only in the browser. The frontend only draws what the backend sends: even the 15 built-in page templates are backend data, and what a user changes on a template (renaming or hiding a slot) is saved through the backend.

Numbers in this document come from named constants in the code. The file is given next to each group so you can find the source.

- [1. Accounts and identity](#1-accounts-and-identity)
- [2. Plans and limits](#2-plans-and-limits) (including [Paying for Pro](#paying-for-pro))
- [3. Notebooks, pages and templates](#3-notebooks-pages-and-templates)
- [4. Sharing and access](#4-sharing-and-access)
- [5. Files and uploads](#5-files-and-uploads)
- [6. The AI assistant](#6-the-ai-assistant)
- [7. Voice notes](#7-voice-notes)
- [8. Scheduled tasks](#8-scheduled-tasks)
- [9. Email and notifications](#9-email-and-notifications)
- [10. Errors and status codes](#10-errors-and-status-codes)
- [11. Not built yet](#11-not-built-yet)

## 1. Accounts and identity

Code: `backend/src/KaiNoteBook.Domain/Users`, `Application/Commands/Users`, `Api/Controllers/AuthController.cs`, `UsersController.cs`.

### Two kinds of account

| | Guest | Google |
| --- | --- | --- |
| How to start | "Continue as guest" on the sign-in page | "Continue with Google" |
| Has an email | No | Yes |
| Notebooks, sharing a link | Yes, within the Free plan | Yes |
| AI chat, Explain, voice notes | **No**, sign in first | Yes |
| Scheduled tasks and their emails | **No**, sign in first | Yes |
| Receives email notifications | No | Yes |

A guest is a real account with its own id. The browser keeps a *guest token* (in `localStorage`, key `an_guest_token`), so the same guest can come back later. If the token is lost, the guest account (and its notebooks) can no longer be reached.

### Signing in

1. The browser goes to the backend's `GET /api/auth/google/login`. If the visitor is currently a guest, their guest token travels along.
2. Google asks for consent and returns to the backend.
3. The backend then does exactly one of these:
   - **Known Google account:** signs it in and refreshes its name and picture from Google.
   - **Guest upgrading:** if the guest token matches a guest account, that same account becomes the Google account. It keeps its id, so **everything the guest created stays**.
   - **New Google account:** creates it.
4. The backend issues a JWT and redirects to the frontend (`Frontend:CallbackUrl`), which stores it in an HTTP-only cookie (`an_session`, 7 days).

The JWT is stateless. It cannot be revoked server-side; it simply expires (`Jwt:ExpiryMinutes`, default 7 days). A user who deletes their account is signed out by the frontend dropping the cookie.

### Roles

- **Member** is the default.
- **DemoAdmin** is the throwaway account behind *Explore the admin demo* ([admin-dashboard.md](admin-dashboard.md#the-admin-demo)): it opens the admin pages with emails and keys hidden and can't act on other people's accounts or money. It is a guest on the Free plan, made by that button only, and deleted after `Demo:SessionHours`.
- **Admin** is given automatically when a Google user signs in with an email listed in `Admin:Emails`, and **taken away** at the next sign-in if the email is no longer listed; or an admin makes a Google user an admin by hand, which stays until an admin takes it away (see [Actions on users](admin-dashboard.md#actions-on-users)). Admins get the Pro plan for free (see [Plans](#2-plans-and-limits)) and may open the [admin area](#admin-area). A guest is never an admin.

### Admin area

The admin dashboard has its own page: [admin-dashboard.md](admin-dashboard.md) (pages, date range and comparison, visitor analytics, changing keys and models without a restart, what is not built). The rules that belong here:

- **Who:** only users whose role is Admin **in the database**. The check does not trust the token's role claim, which can be up to 7 days old. A non-admin is sent to `/dashboard`; the API answers `403`.
- **What it shows:** counts and account details, never anyone's notebook content. The admin can see every user's email.
- **Admins can act, and every action is logged.** Besides changing the outside services' keys and models, an admin can give a user Pro for a number of days, make or unmake an admin, and delete an account ([admin-dashboard.md](admin-dashboard.md#actions-on-users)); each is written to the audit log. You can't change your own role, a role from `Admin:Emails` is changed in the list, and an admin account is deleted only after its role is removed. Admin-made notebook templates are built ([admin-dashboard.md](admin-dashboard.md#templates)). Revenue is worked out from the payment ledger ([admin-dashboard.md](admin-dashboard.md#revenue-from-the-payment-ledger)).
- **Visitors are counted anonymously:** no cookie, no address stored, robots and the admin area left out ([security.md](security.md#privacy-and-deletion)).
### Deleting an account

`DELETE /api/users/me` (Settings → Profile → Delete account, which asks the user to type `delete`). It permanently removes:

- every notebook the user owns, with its pages, elements and uploaded files (covers and attachments);
- their scheduled tasks and the history of those runs;
- their AI usage counters;
- their place on notebooks other people shared with them (the email is removed from those notebooks' share lists);
- the account itself.

It cannot be undone and there is no data export. A failure to delete files from storage is logged but does not stop the deletion.

## 2. Plans and limits

Code: `backend/src/KaiNoteBook.Application/Billing/PlanCatalog.cs` (reads the numbers) and `EntitlementService.cs` (the checks). **The numbers live in `appsettings.json`** (section `Plans`, see [configuration.md](configuration.md#plans)); the pages read them from `GET /api/plans`, so nothing is written down twice. The table below shows the defaults.

### The two plans

| | **Free** | **Pro** (€29.99 per month) |
| --- | --- | --- |
| Notebooks | 5 | Unlimited |
| AI uses | 20 per period | Unlimited |
| Scheduled task runs | 10 per period | 250 per period |
| Page templates, sharing, export | All | All |

Guests are on the Free plan. Admins are on Pro without paying ("complimentary"), and so is anyone an admin has given Pro for a number of days (it ends by itself; see [Actions on users](admin-dashboard.md#actions-on-users)). Everyone else becomes Pro by subscribing (see [Paying for Pro](#paying-for-pro)).

### Paying for Pro

Code: `Domain/Billing/Subscription.cs`, `Application/Commands/Billing`, `EntitlementService.PlanOfAsync`. Setup of the payment provider (Stripe): [external-services.md](external-services.md#stripe-payments).

- **Who may pay:** a signed-in Google account that does not already have Pro. Guests are asked to sign in first (an email address is needed for the receipt). Admins already have Pro. Without a Stripe key and price, nobody can pay and the buttons say "coming soon".
- **The plan is decided here, not by the browser.** `EntitlementService` makes a user Pro if they are an admin or their subscription is paid up; every limit is then read from that plan. A user who just paid is on Pro at once (the checkout is confirmed when they come back), and Stripe's webhooks keep it right afterwards.
- **One subscription per user** (`subscriptions`, kept in step with Stripe by what Stripe reports). Its status is:

| Status | Meaning | Pro? |
| --- | --- | --- |
| `None` | A Stripe customer exists but nothing was paid (checkout abandoned) | No |
| `Active` | Paid and running (it may be set to end at the period's end) | Yes |
| `PastDue` | The last payment failed and Stripe is retrying | Yes, for `Plans:PastDueGraceDays` (default 3) after the period ended, then No |
| `Canceled` | Ended | No |

- **Cancelling** is done by the user in Stripe's customer portal (Settings → Billing → Manage billing). It takes effect at the end of the period already paid for: the status stays `Active` with "ends on <date>" until then. There is no refund by the app (a refund is made in Stripe's dashboard; the backend sees it through Stripe's notification and writes it to the payment ledger).
- **Money is recorded.** Every invoice Stripe reports (collected or failed) and every refund goes into the subscription's payment ledger, one line per invoice, and the price Stripe charges is kept on the subscription. The admin's revenue is worked out from those (`RevenueCalculator`), never from `Plans:PaidPrice`. See [admin-dashboard.md](admin-dashboard.md#revenue-from-the-payment-ledger).
- **A failed payment** keeps Pro for the grace period while Stripe retries the card, and Settings → Billing asks the user to update it. If it still fails, the user goes back to Free. Nothing is deleted.
- **Going back to Free** never deletes anything: notebooks over the limit stay readable and editable (see below), and tasks simply run only while there are runs left.
- **Subscribing again** after the subscription ended is allowed. An old subscription's late "ended" news cannot cancel a new one, and news older than what is already known is ignored, so Stripe's duplicate or out-of-order notifications are safe.
- **Deleting the account** cancels the subscription at Stripe first. If that fails the account is **not** deleted, so nobody keeps paying for an account that is gone.
- The AI-use and task-run allowances use the same monthly period (the account's creation anniversary) for Free and Pro; Pro just has a bigger or no limit.

### What counts as one AI use

| Action | Uses |
| --- | --- |
| A chat message to the notebook assistant (chat or write mode) | 1 |
| An "Explain" of a selection (the AI cursor) | 1 |
| A voice-note recording session | 1 (however many phrases it transcribes) |
| A scheduled task run | 0 (a task run uses a *task run* instead, below) |

A use is **taken before** the model is asked, and **given back** if the request fails before the model answered (a bad provider response, an empty reply). Requests that are rejected as invalid (too long, no access) never take a use.

### What counts as one scheduled task run

A scheduled task calls the AI every time it runs, so each run uses one **task run** from the plan's allowance. This is a separate allowance from AI uses: chatting does not use task runs, and task runs do not use AI uses.

| Action | Task runs |
| --- | --- |
| A task running on its schedule | 1 |
| "Run now" (a trial, or replacing the next run) | 1 |
| A run that fails (the provider failed, the agent wrote nothing, time ran out) | 0: the run is given back |
| A scheduled turn skipped because no runs are left | 0 |

How many tasks a user may *have* is not a plan limit. One account can have up to `Scheduler:MaxTasksPerUser` tasks (default 50), the same on every plan, only to keep the database tidy. What a plan limits is how many times they run.

**When the runs are used up** the owner's tasks pause: the scheduler skips their turns (no failed run is written to the history, so it does not fill up) and moves on. Nothing is deleted or switched off, and the tasks run again when the period starts over. "Run now" is refused at once with a message (`402`). Upgrading adds runs straight away.

### When the allowance starts over

The period is one month, **anchored on the account's creation date**: an account created on the 13th starts a new period on the 13th of every month. When the anchor day does not exist in a short month, the last day is used (a 31st becomes the 28th). The "resets" date shown to the user is the end of the current period. It is the same period for AI uses and for task runs. Plans with an unlimited allowance have nothing to count.

### Where each limit is checked

| Limit | Checked when | Who is stopped | Response |
| --- | --- | --- | --- |
| AI uses | chat, Explain, starting a voice session | Free users who used all 20 | `402` |
| Google account required | chat, Explain, voice, creating a task, a task run | guests | `403` |
| Notebook count | creating a notebook, a task with a "new notebook" destination, a task run that makes a notebook for each run | Free users with 5 notebooks | `402` |
| Task runs | "Run now"; the scheduler before it starts a run; the run itself when it starts (reserving one atomically) | users who used all their runs this period | `402` for "Run now"; the scheduler skips the turn; a run that races past is failed with an explanation |
| Task count | creating a task | accounts that already have `Scheduler:MaxTasksPerUser` tasks (any plan) | `400` |

Existing notebooks and tasks are never deleted or locked when a plan gets smaller; the user just cannot create more notebooks, and tasks run only while there are runs left.

The AI-use and task-run counters are atomic database statements, so two requests arriving together cannot both take the last one. Both live in the `ai_usage` table (one row per user and period).

`GET /api/users/me/entitlements` returns the plan, whether AI can be used, and used/limit for AI, notebooks, tasks and task runs. The frontend's usage meters, the notice on the Scheduled tasks page and the upgrade prompts are built from it.

## 3. Notebooks, pages and templates

Code: `Domain/Notebooks`, `Application/Commands/Notebooks`, `Api/Controllers/NotebooksController.cs`.

- A **notebook** belongs to one owner and has a title (1 to 80 characters), an emoji, a cover (a preset colour or an uploaded image), a default template and a link-access setting.
- A notebook has **pages** in order. A page has a template and **elements**: text, sticky notes, lists, tables, code, equations, shapes, links, images, files and ink strokes. Each element has a position, a size, a z-order and a JSON payload.
- There are **15 templates** in 5 groups: Basic (Blank, Lined, Grid, Dotted), Planners (Daily, Weekly, Monthly), Creators (ContentPlan, Brainstorm, IdeaJournal), Learning (StudyNotes, Cornell, Research) and Developers (ProjectPlan, TechNotes). The template is a background and a set of writing zones, stored as data in the backend (`custom_templates`, the 15 with a `built_in_key`); it never stops a user placing elements anywhere.
- **Admin-made templates.** Admins make more templates, and can edit or retire the 15 built-in ones ([admin-dashboard.md](admin-dashboard.md#templates)): a page colour and up to 100 basic parts (lines, grid, dots, boxes, ellipses, connectors, labels), checked by the backend (`CustomTemplate`, `TemplateSpec`, `TemplateLayer`), never HTML. A notebook's default and each page hold a **template choice** (`TemplateChoice`): a built-in template (kept as its enum value, found by key) or an admin-made one by id. A new template is a draft; once **offered** (published) anyone can choose it; **retired** (unpublished) ones keep working where they are used but can't be chosen again, and a page may keep or change away from its retired template. Choosing a template that isn't offered or doesn't exist is refused (`400`), and a save with a bad choice changes nothing. Editing a template restyles every page that uses it. One in use can't be deleted, and a built-in can't be deleted at all (`400`); a retired built-in still works where it is used. A page with any template can have **sections** ([admin-dashboard.md](admin-dashboard.md#templates)): the AI is told the sections (their ids, labels and purposes) and writes into them, and the frontend puts the text on the lines, in the right row or in the right card; a template without sections is treated as blank paper (the Blank, Lined, Grid and Dotted built-ins have none).
- **Template slots.** Some templates have named slots (labelled boxes). A user can rename a slot, hide it or move it; this is saved per page with `PUT /api/notebooks/{id}/pages/{pageId}/slots/{key}` and needs edit access.
- **Saving.** The editor autosaves in batches with `POST /api/notebooks/{id}/content`: pages (order and template), deleted pages, deleted elements, and upserted elements. Needs edit access. Ids that do not belong to the notebook are skipped.
- **Deleting a notebook** (owner only) removes its pages, elements and shares in the database, and its cover and uploaded files in storage (best effort).
- The notebook list is ordered by most recently changed. A notebook's "changed" time moves whenever its content, title or sharing changes.

## 4. Sharing and access

Code: `Application/Common/NotebookAccess.cs`, `Commands/Notebooks/InviteByEmailCommandHandler.cs`.

A person's access to a notebook is the **strongest** of three sources:

1. **Owner:** full control, including sharing, renaming and deleting.
2. **Invited by email:** the invite has a role, **View** or **Edit**.
3. **Link access** (set by the owner): **Restricted** (only the owner and invited people), **View**, or **Edit** for anyone *signed in* who has the link.

| | View | Edit | Owner |
| --- | --- | --- | --- |
| Read the notebook, use the AI chat on it | yes | yes | yes |
| Change content, upload files, take voice notes | no | yes | yes |
| Share, change link access, rename, delete | no | no | yes |

Details:

- Invite by email: up to **20** addresses at a time, an optional message up to **500** characters, role View or Edit. Inviting an address that is already invited changes its role. The owner's own address is skipped.
- The invitee gets an email unless the inviter turned that off **or the invitee turned share emails off** in Settings. Access is granted either way; a failed email never blocks the invite.
- A signed-out visitor who opens a notebook link sees a page saying what was shared and asking them to sign in. Guests can open a notebook shared by link (they are signed in), but invites are matched by email, so only Google accounts can be invited and receive invites.
- AI uses spent in a shared notebook are charged to **the person asking**, not the owner.

## 5. Files and uploads

Code: `Application/Common/StorageKeys.cs`, `Commands/Notebooks/RequestAssetUploadCommandHandler.cs`, `RequestCoverUploadCommandHandler.cs`.

| Kind | Allowed types | Largest |
| --- | --- | --- |
| Cover image | JPEG, PNG, WebP, AVIF | 5 MB |
| Image on a page | PNG, JPEG, GIF, WebP, AVIF | 10 MB |
| File on a page | anything | 25 MB |

- Files never pass through the API. The backend checks the request and returns a **signed upload URL** (valid 10 minutes); the browser uploads straight to storage. Reading uses a **signed download URL** (valid 1 hour).
- Storage keys: `covers/{userId}/{uuid}.{ext}` for covers and `notebooks/{ownerId}/{notebookId}/{uuid}.{ext}` for everything uploaded into a notebook. Uploads by an editor are stored under the **owner's** prefix, so a key always ties back to one notebook.
- Pages store only the key. The frontend serves `/api/assets?key=...`, which asks the backend whether the signed-in user may open that notebook and then redirects to a fresh signed URL, so saved pages never hold expiring links.
- A custom cover must be a key issued to the same user, and the upload must exist and match the type and size, or creating the notebook fails.

## 6. The AI assistant

Code: `Application/Ai`, `Application/Queries/Ai`, `Api/Controllers/AiController.cs`, and `docs/drawing-engine.md` for drawings.

### Chat

`POST /api/ai/chat` streams newline-delimited JSON events: `text` (a piece of the reply), `tool` (a status line such as "Searching the web"), `op` (a change to the page), `error`, `done`.

Two modes:

- **chat** answers questions in text. It **cannot edit, delete or add elements or pages**, even if the model tries. The one thing it can do to the page is draw, when the user asks for a drawing or diagram.
- **write** may change the page: add, update and delete elements, create pages, and draw.

The backend builds the prompt from the notebook itself (the page's elements, the other pages, the template, free areas) and never trusts the browser's copy. The user must have at least view access to the notebook.

Inputs are bounded because everything is sent to a third party: up to **60** turns, 60,000 characters per turn, a selection of up to 16,000 characters and 4 images (images must be JPEG, PNG or WebP data URLs), and up to **3 attached documents** of 400,000 characters each. The tool loop ends after at most 6 model steps in chat mode and 12 in write mode; the last step has tools switched off so a run always ends with an answer.

PDF and Word files are read by the backend (`POST /api/documents/extract`, up to 5 MB each); only the extracted text is sent back to the browser, which attaches it to each message. Nothing is stored. A file already uploaded into a notebook is read from storage after the same access check as opening it (`/api/documents/extract-stored`). Scanned PDFs with no text layer are refused (`422`); the browser then draws the first pages as pictures instead.

### Tools the model can use

| Tool | Does | Available |
| --- | --- | --- |
| `add_element`, `update_element`, `delete_element`, `create_page` | edit the page | write mode and scheduled tasks |
| `draw_diagram`, `draw_illustration`, `draw_sketchnote` | hand-drawn diagrams, labelled illustrations, full illustrated note pages | chat and write mode, only when the request asks for a drawing; scheduled tasks when the instructions ask for one |
| `web_search` | web results with titles, snippets and links | chat, write and tasks, when a Tavily key is set |
| `youtube_search` | video results with title, channel and link | chat, write and tasks, when a YouTube key is set |

A search tool is only offered when its key is configured. Search results go back to the model, never straight to the page. Links the model writes are turned into link cards on the page, with previews.

A request for a picture always gets one: the first step is forced to draw. Drawings are built by the drawing engine in the backend and placed on the page by the browser.

### Explain

`POST /api/ai/explain` writes a quick note about the user's selection (text, images of handwriting or drawings, and the text of selected files): at most about **45 words**, plain text, in the language of the selection, cut to 600 characters. The note is placed next to the selection.

### Model and failure behaviour

One model serves every AI feature (`Gemini:Model`). If the provider is busy the user sees a "busy" message (`429`); if AI is not configured, `503`. A run that fails before any answer does not use up an AI use.

## 7. Voice notes

Code: `Commands/Notebooks/StartVoiceSessionCommandHandler.cs`, `TranscribeVoiceNoteCommandHandler.cs`.

1. The browser asks for a session: `POST /api/notebooks/{id}/voice/session`. The backend checks edit access, that speech-to-text is configured, and takes **one AI use**. It returns a short token valid for **3 hours**, tied to that user and notebook.
2. The browser detects speech locally and sends only the spoken phrases, as 16 kHz mono 16-bit WAV of about 20 seconds at most, to `POST /api/notebooks/{id}/voice/transcribe` with the token.
3. A phrase must be between 64 bytes and **2 MB**. The language is optional (auto-detected when left out). The transcript is returned and written onto the page by the browser.

Because silence is never sent, it is never billed by the speech provider.

## 8. Scheduled tasks

Code: `Domain/Scheduling`, `Application/Scheduling`, `Application/Commands/Scheduling`, `Infrastructure/Scheduling/ScheduledTaskService.cs`, `Api/Controllers/TasksController.cs`.

A scheduled task tells the AI agent to do something on a schedule, with nobody watching, and saves the result into a notebook.

### Defining a task

- A name (up to 100 characters) and instructions (10 to 4,000 characters).
- **When:** a time zone plus a schedule: daily, weekdays, weekly on chosen days, monthly on a day from 1 to 28, every 1 to 12 hours, or a custom five-field cron expression. **Runs must be at least 15 minutes apart** (default; `Scheduler:MinIntervalMinutes`).
- **Where the results go:**
  - *Existing notebook:* written onto a new page at the end (or the last page if it is still empty).
  - *New notebook:* one notebook is created when the task is saved, and results go into it.
  - *A new notebook every run:* each run creates a notebook named `<title> · <date>`.
- A page template for the pages it writes.
- **Email me when it finishes** (on by default, can be turned off per task).
- A task can be paused and resumed. Creating a task needs a Google account. Each run uses one of the plan's monthly **task runs** (see [Plans and limits](#2-plans-and-limits)); how many tasks a user may have is capped the same for everyone (`Scheduler:MaxTasksPerUser`).

### Running

A background service in the backend (`ScheduledTaskService`) wakes every **30 seconds**:

1. It marks runs that stopped reporting back as failed (running for more than 15 minutes, or queued for that long).
2. It starts every enabled task that is due, unless its owner has used all their task runs for the period (then the turn is skipped, with no run recorded). Starting is a single atomic database update of the task's next-run time, so two backend instances cannot start the same run.
3. It starts queued runs (from "Run now"), at most **3 runs at the same time**.

Each run is limited to **5 minutes**. The agent gets the same tools as in the notebook chat (web and YouTube search, writing, and drawing when the instructions ask for it). It writes with the *flow layout*: elements are stacked top to bottom in a column, long text and lists are split across pages, and drawings are placed whole. Template zones are ignored, so a task's pages can overlap a template's printed areas.

When a run starts, it takes one task run from the owner's allowance; if the run fails, the run is given back.

A run fails, with a message the user can read, when: AI is not configured, the owner is a guest, the owner has no task runs left (a run started just as the last one was taken), the notebook limit is reached for a "new notebook every run" task, the destination notebook was deleted, the agent wrote nothing, the provider failed, or the 5 minutes ran out. A failed run leaves no empty notebook or pages behind.

### Run now

Starts a run within about 30 seconds, and uses one task run. It is refused at once (`402`) when the owner has none left. The user chooses:

- **Just a trial:** an extra run; the schedule is unchanged.
- **Replace the next run:** counts as the scheduled run, and the next scheduled time moves on.

A task that is already running cannot be started again (`409`). Every run is kept in the history with its steps, outcome and a link to the notebook.

## 9. Email and notifications

Code: `Application/Common/Interfaces/IEmailSender.cs`, `Application/EventHandlers`, `Infrastructure/ExternalServices/Emailing`.

Two emails exist, and one kind of in-app notice (below the table):

| Email | Sent to | When |
| --- | --- | --- |
| Notebook invite | the invited address | someone is invited and the inviter did not turn the email off |
| Task result | the task's owner | a run finishes (success or failure) and the task's email switch is on |

A person can switch each one off for themselves in **Settings → Notifications**:

- **Shared notebooks:** no invite emails to me.
- **Scheduled task results:** no task emails to me, whatever each task is set to. This is the master switch.

Rules:

- Guests have no email address, so they receive nothing; the UI asks them to sign in with Google.
- Sending is best effort. A mail problem is logged and never undoes a run or an invite.
- Without a SendGrid key the backend only logs the email it would have sent.
- Billing receipts will come from Stripe, not from this app.

**In-app notices (realtime).** While a user has the app open, the backend also pushes short notices to them over SignalR (`/hubs/me`, `IUserNotifier`), and the frontend shows each as a toast with an **Open** link. On the dashboard the page is also refreshed so lists and the plan badge are current; inside a notebook only the toast appears, so the writing isn't disturbed. They are sent when:

| Notice | When | Opens |
| --- | --- | --- |
| *“Name” finished* / *didn't finish* | a scheduled task run ends, in any way it was started | the task's page |
| *Ann shared “Title” with you* | a notebook is shared with an address that has an account (also when the inviter turned the email off, and regardless of the email switch above) | the notebook |
| *You're on Pro now* / *We couldn't take your last payment* / *Your payment went through* / *Your Pro plan has ended* | the subscription changes (checkout confirmed or a Stripe webhook); a change that alters nothing says nothing | billing settings |

A notice goes only to a user who is connected at that moment and is not stored; a notice that fails to send never fails the run, the invite or the webhook. The admin's own feed is described in [admin-dashboard.md](admin-dashboard.md#realtime-with-signalr).

## 10. Errors and status codes

The backend returns a plain JSON string as the error body for expected failures, written for the user to read. An error nobody expected (a crash, a database or provider that is down) comes out as `application/problem+json` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)) whose `detail` is a safe message with a short `reference`; the full error is only in the server log under that reference. The frontend's `backendApi` turns either shape into an error with the message.

| Status | Meaning |
| --- | --- |
| `400` | The request is invalid (too long, bad schedule, bad input) |
| `401` | Not signed in, or a voice session expired |
| `402` | A plan limit was reached (AI uses, notebooks, tasks) |
| `403` | Not allowed: no permission on the notebook, or a guest using a Google-only feature |
| `404` | Not found, or the user has no access (the two look the same on purpose) |
| `409` | A task is already running |
| `413` | An upload, request or audio clip is too large |
| `429` | Too many requests, or a provider is busy; try again shortly |
| `502` | The AI provider failed |
| `503` | A service is not configured (AI, voice, storage), or one the app depends on is not responding |
| `500` | An unexpected error (see above) |

## 11. Not built yet

- **Payments in production.** Paying for Pro works in Stripe's test mode (a sandbox with no real money). Going live means activating a Stripe account and switching to live keys; see [external-services.md](external-services.md#going-live-later). There is no yearly plan and no refund flow in the app (refunds are made in Stripe's dashboard).
- **Admin actions.** Granting Pro, changing a role, deleting accounts and making templates are built ([admin-dashboard.md](admin-dashboard.md#actions-on-users)); the 15 built-in templates are editable in the same editor.
