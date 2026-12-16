# Glossary

The words this project uses, with what they mean here. Terms are in alphabetical order.

| Term | Meaning |
| --- | --- |
| **Account type** | `Guest` or `Google`: how a user signed in. Independent of the *role* |
| **Admin** | A user with the Admin role: given when their Google email is in `Admin:Emails` (and removed when it no longer is), or by hand by another admin. Gets the Pro plan for free and may open the admin dashboard |
| **Admin dashboard** | The owner's area (`/admin`): overview, Live View, traffic, revenue, users, plans and integrations. Shows counts and account details, never notebooks. See [admin-dashboard.md](admin-dashboard.md) |
| **Audit log** | `admin_audit_log`: who did which admin action (changed a setting, synced payments, gave Pro, changed a role, deleted an account), never the values. Shown at `/admin/audit` |
| **Agent** | The AI assistant that works inside a notebook: it answers, writes on pages, draws and searches |
| **AI cursor** | The tool that lets a user select part of a page and ask the AI about it or Explain it |
| **AI use** | The unit of the AI allowance: one chat message, one Explain, or one voice-note session. Scheduled tasks use task runs instead |
| **Aggregate** | A group of entities loaded and saved together, with one **root** that guards the rules. `Notebook` (root of its pages, shares and, through pages, elements) and `ScheduledTask` (root of its runs) are roots; so are `User` and `Subscription`. A dependent entity can only be created through its root |
| **Anniversary** | The day of the month an account was created. The Free plan's monthly AI period starts over on it |
| **Chat mode / write mode** | The two ways to use the agent. Chat answers in text; write changes the page |
| **Command / query** | A use case that changes data (command) or only reads (query), sent through MediatR to exactly one handler |
| **Complimentary** | A plan given without paying: Pro for an admin, or Pro an admin gave a user for a number of days |
| **Cover** | A notebook's front: a preset colour or an uploaded image |
| **Destination** | Where a scheduled task writes: an existing notebook, a new notebook, or a new notebook on every run |
| **Domain event** | Something an entity records that other code reacts to after the change is saved, for example an invite email or deleting files |
| **Drawing engine** | The TypeScript the backend runs (with Jint) to build diagrams, illustrations and sketchnotes as pen strokes and labels |
| **Element** | One thing on a page: text, sticky note, list, table, code, equation, shape, link, image, file or ink |
| **Entitlements** | What a user's plan allows and how much they have used. Read from `GET /api/users/me/entitlements` |
| **Explain** | The AI cursor's action that writes a short note about a selection |
| **Flow layout** | How a scheduled task's output is placed: stacked top to bottom in one column, long text and lists split across pages, drawings placed whole |
| **Funnel** | In the admin's traffic report: visits, then the accounts created in the range and how many made a notebook, used the AI and subscribed |
| **Free / Pro** | The two plans. Pro is `Paid` in the code |
| **Guest** | A visitor with an account but no sign-in. Can create notebooks within the Free plan; cannot use AI, tasks or voice until signing in with Google |
| **Guest token** | The secret that lets a guest's browser reclaim its account, kept in `localStorage` |
| **Invite** | A share of a notebook with an email address, as View or Edit |
| **Integration** | One of the outside services whose key and model an admin can change from the dashboard without a restart (Gemini, Tavily, YouTube, Fish Audio, SendGrid, Stripe, IPinfo) |
| **JWT** | The signed token the backend issues at sign-in; the frontend keeps it in the `an_session` cookie |
| **Link access** | A notebook's setting for anyone signed in with the link: `Restricted`, `View` or `Edit` |
| **Live View** | The admin page that shows who is on the site right now: visitors, a map, page views per minute and what they are doing, updated live over SignalR |
| **Master key** | `Integrations:MasterKey`: the key, kept outside the database, that encrypts the API keys an admin saves in the dashboard |
| **Money** | A value object: an amount in whole units and its currency, made only through `Money.Create`, which refuses a negative amount or a bad currency code. See [database.md](database.md#payments) |
| **MRR** | Monthly recurring revenue: each paid-up subscription's price (as Stripe reports it) spread over a month, added up by `RevenueCalculator` |
| **Notebook** | A set of pages with a title, emoji and cover, owned by one user |
| **Op** | A change the backend asks the browser to apply to a page, such as `add`, `update`, `delete`, `create_page` or `drawing`. The browser previews it for the user to keep or discard |
| **Page** | One 816 × 1056 px sheet with a template and elements |
| **Payment ledger** | The `payments` table: one line per Stripe invoice of a subscription (collected or failed, and how much was refunded). Real revenue is added up from it. See [admin-dashboard.md](admin-dashboard.md#revenue-from-the-payment-ledger) |
| **Period** | The month over which AI uses and task runs are counted, starting on the account's monthly anniversary |
| **Pro** | See *Free / Pro* |
| **Result** | The outcome of a use case that can fail in an expected way, carrying a value or a user-safe message |
| **Role** | `Member`, `Admin` or `DemoAdmin` (the admin demo's throwaway account) for the app; `View`, `Edit` or `Owner` for a notebook |
| **Run** | One execution of a scheduled task, kept in the history with its steps and outcome |
| **Task run (allowance)** | The unit of the scheduled-task allowance: each run, on a schedule or with Run now, uses one. A failed run is given back. Separate from AI uses |
| **Run now** | Starting a task early: either a trial or a replacement for the next scheduled run |
| **Scheduled task** | An instruction for the agent plus a schedule and a destination; it runs by itself and can email the result |
| **Share** | Giving someone access to a notebook, by email invite or by link |
| **SignalR** | The library behind the realtime features: the backend pushes a message to the browser over a WebSocket instead of the page asking again and again |
| **Stripe** | The payment provider. Pro is paid on Stripe's hosted pages; the app keeps a copy of the subscription. Used in test mode (a sandbox with fake money) for now |
| **Subscription** | A user's paid Pro plan: its status (`Active`, `PastDue`, `Canceled`, `None`), when the paid period ends and whether it is set to end. Kept in step with Stripe |
| **Visit / page view** | A visit is one anonymous visitor from their first page until 30 minutes without a sign of life; a page view is a page opened in it. Counted without cookies, with no address stored |
| **Signed URL** | A short-lived address that lets the browser upload or download one file directly from storage |
| **Skill** | A playbook added to the AI's prompt when a request calls for it (for example how to write a sketchnote) |
| **Slot** | A named, editable printed area of a page template; a user can rename, hide or move it |
| **Specification** | A reusable definition of which rows to read (filter, includes, ordering) |
| **Admin demo** | A button on `/admin/sign-in` that signs a visitor in with a throwaway `DemoAdmin` account: it can look at the admin site (emails and keys hidden) and make its own templates, but not act on other people's accounts, money or keys. Deleted after a day |
| **Template** | A page's paper: backend data: a colour, basic parts and writing sections. 15 come built in (seeded at start, editable and retirable), and admins can make more |
| **Ticket** | A short-lived (2 minutes) signed proof of who a user is, used only to open a SignalR connection, because a script can't read the session cookie |
| **Tool** | An action the AI can call, such as `add_element`, `draw_diagram` or `web_search` |
| **Webhook** | A message Stripe sends to `/api/billing/webhook` when something happens to a subscription (renewal, cancellation, failed payment). The app trusts it only if its signature verifies |
| **Unit of work** | The single save at the end of a use case; domain events are sent after it |
| **Zone** | A writing area of a template that the AI can place text into so it lines up with the paper |
