# Admin dashboard

The admin area (`/admin`) is where the owner watches the business and changes how the app is wired. It is **for admins only**, it shows **counts and account details but never anyone's notebooks**, and everything it shows comes from the backend (`/api/admin/*`).

- [Who can use it](#who-can-use-it)
- [The pages](#the-pages)
- [Date range, comparison and refreshing](#date-range-comparison-and-refreshing)
- [Realtime with SignalR](#realtime-with-signalr)
- [Visitor analytics](#visitor-analytics)
- [Integrations: keys and models](#integrations-keys-and-models)
- [Revenue from the payment ledger](#revenue-from-the-payment-ledger)
- [Actions on users](#actions-on-users)
- [Templates](#templates)
- [Where the numbers come from](#where-the-numbers-come-from)
- [Not built yet](#not-built-yet)
- [Trying it](#trying-it)
- [Where the code is](#where-the-code-is)

## Who can use it

- **An admin is a user whose role is `Admin` in the database.** The role comes from one of two places. An email listed in `Admin:Emails` (`appsettings.json`) makes a Google user an admin when they sign in, and takes the role away at the next sign-in if the email is no longer listed. Or an existing admin makes another Google user an admin by hand (see [Actions on users](#actions-on-users)); that role stays until an admin takes it away. A guest is never an admin. Admins also get Pro for free.
- **The check reads the database on every request**, not the role inside the sign-in token (which can be up to 7 days old), so a demoted admin loses access at once. A non-admin gets `403` from the API and is sent to `/dashboard` by the page. Without a token the API answers `401`.
- The pages call the backend with the signed-in user's token; the frontend decides nothing about who may look. See [security.md](security.md#authorization).
- **Signing in** is at `/admin/sign-in`: **Continue with Google** (only an account that is an admin gets past the next step) or **Explore the admin demo** (see [The admin demo](#the-admin-demo)). A signed-out visitor who opens any `/admin` page is sent there. The user sign-in page has a small *Take the admin tour* link to it.

## The pages

| Page | Shows | API |
| --- | --- | --- |
| **Overview** `/admin` | For a date range: sign-ups, notebooks created, AI uses, task runs, scheduled runs and failed runs, each against another period, and a per-day chart. "Right now": users (Google, guests, admins), notebooks, paying subscribers, monthly revenue and which outside services are set up | `GET /api/admin/overview` |
| **Live View** `/admin/live` | Visitors right now, visits, page views and sign-ups today; a map of where visitors are; page views per minute for the last 30 minutes; what visitors are doing; a list of places; and a feed of what just happened (new visitor, new sign-up, new Pro subscriber) | `GET /api/admin/live`, then SignalR `/hubs/live` |
| **Traffic** `/admin/traffic` | For a date range: visits and page views (against another period), pages per visit, sign-up rate, a per-day chart, the sign-up funnel, top pages, referring sites, countries and cities | `GET /api/admin/traffic` |
| **Revenue** `/admin/revenue` | For a date range: net revenue, money collected, refunded and failed payments (each against another period), and a per-day chart of the money; and as things stand: monthly recurring revenue (also after cancellations), active, ending, failed and cancelled subscriptions, the latest payments and the subscriptions with their prices. See [Revenue](#revenue-from-the-payment-ledger) | `GET /api/admin/revenue` |
| **Users** `/admin/users` | Search by email or name, filter by account type, role and plan, sort, page through. A user's page (`/admin/users/[id]`) shows plan, subscription, usage this period and recent runs, and the actions an admin can take ([Actions on users](#actions-on-users)) | `GET /api/admin/users`, `/users/{id}`, and the actions |
| **Plans** `/admin/plans` | The plan limits, price and scheduler settings from `appsettings.json`, read-only | `GET /api/admin/settings` |
| **Templates** `/admin/templates` | Page templates admins make: a card for each with its status (draft or offered), category, version and where it is used; an editor with a live preview ([Templates](#templates)) | `GET/POST /api/admin/templates`, `GET/PUT/DELETE .../{id}`, `POST .../{id}/publish` |
| **Integrations** `/admin/integrations` | Every outside service with its keys and models, where each value comes from, and forms to change them | `GET/PUT /api/admin/integrations`, `POST .../{id}/test` |
| **Audit log** `/admin/audit` | What admins changed, newest first: integrations, payments synced, Pro given or taken back, roles changed, accounts deleted, templates made, changed, offered or deleted | `GET /api/admin/audit` |

The full request and answer shapes are in [api-reference.md](api-reference.md#admin).

## Date range, comparison and refreshing

Overview, Traffic and Revenue share one control, modelled on Shopify's analytics:

- **Range:** presets (Today, Yesterday, Last 7 / 30 / 90 days, Week to date, Month to date, Last month, Year to date), From and To fields, or a two-month calendar. Nothing changes until **Apply**. The default is the last 30 days; at most 366; days are UTC and the future is not allowed (a backwards range is turned round).
- **Compare to dates:** against the **previous period** (the same number of days right before), the **same period last year**, or nothing. Each number shows its change (up or down, a percentage), and the chart draws the compared period as a dashed line, day by day (the two periods are always as long as each other).
- **Auto-refresh:** a switch that reloads the numbers every 30 seconds while the tab is visible.
- The choices live in the address (`?from=&to=&compare=&refresh=1`), so a view can be bookmarked, shared and reloaded.

The Live View updates itself as things happen (see [Realtime](#realtime-with-signalr)) and has no date range, since it is about right now.

## Realtime with SignalR

The Live View is not polled. The browser opens a **WebSocket** to the backend (`/hubs/live`, SignalR) and the backend pushes to it. The same mechanism carries notices to normal users (below); the generic client is `useHub` in `frontend/lib/realtime/use-hub.ts`.

- **What is sent.** *Snapshots* (the numbers on the page, as from `GET /api/admin/live`): at most once a second when something changed, at least every 10 seconds, and nothing at all while no admin is connected. *Feed lines* are sent at once: "New visitor from Brisbane, Australia" (`TrackVisitCommandHandler`), "New sign-up with Google" or "New guest account" (the sign-in handlers), "A new Pro subscriber" (the billing handlers). A feed line shows up a few tens of milliseconds after the request that caused it. New sign-ups and subscribers also raise a toast.
- **Who publishes.** The handlers call `ILiveNotifier` (Application); `LiveViewNotifier` (Api) keeps the last 20 lines in memory and hands them to an admin who connects, then forwards new ones.
- **Signing in.** A browser can't read the HttpOnly session cookie, so the page asks its own server (`POST /api/realtime/ticket`) for a **ticket**: an HMAC-signed `userId.expiry.signature` valid for **2 minutes**, made by `RealtimeTicketService` with a key derived from `Jwt:Secret`. It is not a JWT and is accepted **only on `/hubs/...`** (`JwtBearerEvents.OnMessageReceived`), never as a Bearer token on the API. Each connect and reconnect fetches a new one. The ticket only says who the user is: the **Admin** policy still reads the database when the connection opens, so a member gets `403` on `/hubs/live`.
- **If it breaks.** The client reconnects by itself (0, 2, 5, 10, 30 seconds, with a new ticket each time) and the page shows *Connecting*, *Reconnecting* or *Offline*. While not live, the page falls back to fetching `GET /api/admin/live` every 10 seconds, so it never freezes.
- **Every 30 minutes** the client closes and reopens the connection, so that the backend checks again that the user is still an admin (an open connection survives a demotion until it closes).
- **One instance.** There is no backplane yet. A live line reaches only the admins connected to the instance that handled the event; the others catch up with the next snapshot (within 10 seconds) but not with the feed line. Several instances need a Redis backplane ([roadmap.md](roadmap.md)). Live lines are not stored: after a restart the feed starts empty.

## Visitor analytics

Behind the Live View and Traffic pages. Code: `TrackController`, `Application/Visitors`, `VisitorStore`.

- **Counting.** The site's tracker (`VisitTracker`, in the root layout) sends each page view and a heartbeat every 30 seconds while the tab is visible to `POST /api/track`. A **visit** is one anonymous visitor from their first page until 30 minutes without a sign of life; a **page view** is a page opened in it. "Visitors right now" are those seen in the last 5 minutes.
- **What is left out:** robots and scripts, the admin area, the API, browsers that send *Do Not Track*, and a move between two pages of the site as a referrer.
- **Anonymous by design.** No cookie. The visitor is a hash of network address and browser with a key that changes daily, so nobody can be followed from one day to the next, and the address is **never stored**. Only the page (without its query string and with ids replaced, `/notebooks/:id`), the referring site and the country and city are kept. Visits are deleted after `Analytics:RetentionDays` (400). See [security.md](security.md#privacy-and-deletion).
- **Places** come from IPinfo (see [external-services.md](external-services.md#ipinfo-visitor-locations)): one lookup per visit, remembered for a day. Without the token the visits are still counted, just without a place; if the token's quota runs out the free Lite service gives the country only, which the list shows but the map cannot plot.
- **What the visitors are doing** (last 10 minutes): browsing the site, in a notebook, on the pricing or billing page, and (counted as signed-in users, not visitors) using the AI.
- **The funnel** is Visits, then the accounts created in the range (admins left out) and how many of them made a notebook, used the AI and subscribed. It follows accounts and not visitors, because visitors cannot be followed across days. The first percentage is therefore sign-ups per visit.
- **Behind a proxy** set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`, or every visit comes from the proxy's address ([deployment.md](deployment.md)).

## Integrations: keys and models

The Integrations page changes the **keys and models of the outside services from the admin site**, with **no restart**.

- **A fixed list of services:** Gemini (key, model), Tavily (key), YouTube (key), Fish Audio (key, model), SendGrid (key, sender address and name), Stripe (secret key, price id, webhook secret) and IPinfo (token). The list is `IntegrationCatalog` in the Application layer. Adding a service that is not in it needs code (an adapter), so it is not something this page can do. **Not editable here:** the database connection, `Jwt:Secret`, Google sign-in, the S3 bucket and the master key.
- **What wins.** A value saved on this page overrides the same setting in the configuration (`appsettings.json`, user secrets, environment variables). Each field says where its value comes from: *Saved here*, *From configuration* or *Not set*. **Use configuration** removes the saved value so the configuration applies again. The defaults that must always exist (`Gemini:BaseUrl`, `Gemini:Model`, `FishAudio:Model`) stay in `appsettings.json`; the page can override them but not remove them.
- **Secrets are encrypted.** A key or token is encrypted with **AES-256-GCM** before it goes into the database (`service_settings`), under a **master key** that is kept outside the database (`Integrations:MasterKey`, 32 random bytes as base64; user secrets in development, an environment variable in production). Each value is bound to its setting, so a value copied to another setting does not decrypt. A copy of the database alone gives up no key. **If the master key is lost or changed, the saved secrets can't be read** (the configuration value applies instead, and an admin saves the keys again). Without a master key the page still works for models and sender names, and says secrets can't be saved. See [configuration.md](configuration.md#integrations-master-key).
- **A secret is never sent back whole.** The API and the page show only its last four characters behind dots (`••••m7ms`). To change a key you type a new one; leaving the box empty keeps the old one.
- **No restart.** The services (AI, search, voice, payments, locations) are singletons that look at the current settings and rebuild themselves when one changes (`ReloadableProxy`); email is made per request. Every instance reads the saved settings again every 30 seconds, so a change made on one reaches the others.
- **Test connection** sends one small, harmless request to the provider with the saved settings and says whether the key is accepted (for Stripe also test or live mode and whether the price is active). Some providers count it (a YouTube call is one quota unit, a Tavily search one credit). It tests what is **saved**, so save first. No message ever contains a key.
- **Audit log.** Every change is written to `admin_audit_log`: who, which setting and whether it was set or reset, never the value. The page lists the latest ones, and the full log is at `/admin/audit` ([Audit log](#audit-log)).
- **Checks.** A value is trimmed and refused if it is too long, has spaces or line breaks (a sender name may have spaces), a model with odd characters, a sender that is not an email address, or a Stripe key, price or webhook secret with the wrong start (`sk_`, `price_`, `whsec_`). A request with a bad value changes nothing.

## Revenue from the payment ledger

The Revenue page works out revenue from **money Stripe actually collected**, not from a price in a setting. Code: `Domain/Billing` (`Subscription`, `Payment`, `SubscriptionPrice`, `RevenueCalculator`) and `Domain/Common/Money.cs`; the table is described in [database.md](database.md#payments).

- **Where the ledger comes from.** Stripe's webhooks `invoice.paid`, `invoice.payment_failed` and `charge.refunded` (next to the three `customer.subscription.*` events), and the first invoice, which is written when the user comes back from checkout, so it is there even without the webhook. There is one ledger line per Stripe invoice (`payments.invoice_id` is unique), so a notification delivered twice or late counts once; a failed invoice that a retry then collects becomes one paid line; a paid one is never turned back into failed.
- **Refunds.** A refund names a *charge*, and a charge no longer says which invoice it paid, so the backend asks Stripe which invoice the charge's payment belongs to and then records the running total refunded for that invoice (never more than was paid, and only a larger total counts, so repeats change nothing). A refund of something that is not a subscription invoice is ignored. If Stripe can't be reached the webhook answers with an error and Stripe sends it again later.
- **What a subscription brings in per month** (`RevenueCalculator`, used by the Overview card and the Revenue page): its price spread over a month, so a yearly price is divided by 12, a three-monthly one by 3, and a quantity multiplies. It uses the price Stripe reported for the subscription (`subscriptions.price_*`), not `Plans:PaidPrice`, and is the list price (a coupon is not taken off). "After cancellations" leaves out the subscriptions set to end at the period's end.
- **Money collected in a range.** *Collected* is the invoices paid in the range; *refunded* is the money given back in the range, on the day the refund was made whichever day the invoice was paid; *net* is collected minus refunded and **can be below zero** (a refund of an earlier month's invoice). *Payments* counts paid invoices and the card notes how many failed. Days are UTC, like everywhere else.
- **One currency.** Everything is shown in `Plans:Currency`. A payment in another currency is left out of the totals and a note says how many, and a paid-up subscription with no price yet (or in another currency) is left out of the monthly figure and a note says how many: amounts in different currencies can't be added without an exchange rate.
- **One rule for "paid up".** `Subscription.PaidUpAt(cutoff)` is the only definition: active, or past due with its period ended no earlier than the grace cutoff. The code (`GrantsPro`, `IsPaidUp`) and the database queries (the counts, the Users plan filter, the subscriptions the revenue is worked out from) all use it, so the dashboard and a user's plan can't disagree.
- **Sync from Stripe.** The button on the Revenue page (`POST /api/admin/revenue/sync`) reads each customer's latest subscription, invoices and refunds from Stripe and fills in what the app is missing: the price of a subscription from before prices were kept, invoices from before the ledger existed, and anything a webhook never delivered. It looks at up to 200 subscriptions, most recently changed first (it says when there are more), keeps going when one customer can't be read (and counts them), and is safe to press again: what is already known changes nothing. Each run is written to the audit log (`payments.synced`).
- **Tax.** A ledger amount is what the customer was charged, so it includes any VAT or sales tax Stripe added on top of the price, while monthly recurring revenue uses the price before tax. The two are therefore not directly comparable when tax applies.
- **Setting Stripe up.** Add `invoice.paid`, `invoice.payment_failed` and `charge.refunded` to the webhook endpoint's events ([external-services.md](external-services.md#stripe-payments)). With `stripe listen` every event is forwarded already.

## Actions on users

On a user's page (`/admin/users/[id]`) an admin can give Pro, change the admin role and delete the account. Each one is done by the backend (`Application/Commands/Admin`), which checks the caller is an admin and applies the rules, and each is written to the [audit log](#audit-log). The buttons are disabled where a rule already says no, but the backend is what refuses.

- **Give Pro for free.** For 7, 30, 90 days or a year (the API takes 1 to 3650 days). It is a field on the user (`users.complimentary_pro_until`), so it ends by itself and replaces an earlier gift, and the plan rule (`EntitlementService.PlanFor`) treats the user as Pro while it runs, next to an admin or a paying subscriber. The user is told with a notice and a toast. *Take back* ends it at once and does not touch a plan the user pays for. Only a Google account can be given Pro, and an admin has it already.
- **Admin role.** *Make admin* gives the role by hand (only to a Google account); *Remove admin role* takes it away. Two sources of the role are kept apart (`users.admin_granted_by_hand`): an address on `Admin:Emails` is an admin because of the list, and the list's rule still applies at sign-in (the role goes when the address is taken off); an admin made by hand stays one until an admin removes it, and sign-in leaves it alone. Rules: **nobody changes their own role**, so an admin can't lock themselves out or leave the site with none; **a role that comes from the list is removed in the list**, because the next sign-in would put it back; if a by-hand admin's address is later added to the list, the role becomes the list's.
- **Delete account.** The same use case as the person's own *Delete account* in Settings: it ends a subscription at Stripe first (and stops if that fails), then deletes the notebooks and files, tasks and access to shared notebooks. The admin has to type the account's email (or "delete" for a guest). It is refused for **yourself** (use Settings) and for **an admin** (remove the role first). **Only the account's id** goes in the audit log, so the log doesn't keep what the deletion was meant to remove.

### Audit log

`/admin/audit` lists the latest 200 entries of `admin_audit_log`: when, who, what, on what and a short detail. The actions are `integration.changed`, `payments.synced`, `user.pro_granted` (detail: days and end date), `user.pro_revoked`, `user.role_changed` (detail: *Member → Admin* or *Admin → Member*) and `user.deleted` (detail: *Google account* or *Guest account*), and for templates `template.created`, `template.updated`, `template.published`, `template.unpublished` and `template.deleted` (the target is the template's id, the detail its name). An entry for a user links to their page; it never holds a key, a value or content. An action that is refused, or that changes nothing (taking back a gift that was never given), is not logged.

## Templates

`/admin/templates` lists every page template people can choose: in the create-notebook dialog, as a notebook's default, and from a page's *Change template* menu. An admin can make new ones, and can also edit or retire **the 15 built-in ones**: they are stored in the same table and use the same format (see [Built-in templates](#built-in-templates)).

- **A template is data, never markup.** It is a page colour and up to 100 *parts*, drawn first to last: **ruled lines**, a **grid**, **dots**, a **box** (fill and/or border, rounded corners), an **ellipse**, a **connector** (a line between two named parts) and a **label** (a line of text). Each part has a region on the 816 × 1056 page, a colour and an opacity, plus what its kind needs (spacing, line width, dot size, corner radius, text, font size, bold, alignment, dashed, turn, letter spacing, upper case, monospace, shadow). A colour is `#rrggbb`, `#rrggbbaa` or a pair `light|dark` (for example `#ffffff|#18181b`), drawn with the CSS `light-dark()` function so one template can have a light and a dark paper. A part can be given a **key**; parts with the same key are one *slot* that people can rename, hide and (if marked movable) drag, and a connector follows the slots it joins. There is no HTML, SVG or script to put in, so a template can't run code; the one place it becomes SVG is `CustomPaper` in the frontend, which reads only numbers, colours and text.
- **The backend checks it** (`Domain/Templates`: `CustomTemplate`, `TemplateSpec`, `TemplateLayer`, `TemplateZone`): every region has to lie on the page, colours must be written as above, spacing 6 to 200, opacity 0.05 to 1, a label 1 to 80 characters with a font size from 8 to 72, a name up to 60 characters and a description up to 120; a section needs a readable id (unique in the template), a label up to 40 characters, a purpose up to 120, rows or cells big enough to write in (at least 12 pixels), at most 40 rows or 42 cells in 1 to 8 columns, and a note to the AI up to 800 characters. The editor shows the message when something is refused.
- **Draft, offered, retired.** A new template is a **draft**, seen only by admins. *Offer to everyone* publishes it (`GET /api/templates` lists published ones for every signed-in user); *Stop offering* retires it. **Pages and notebooks that already use a retired template keep drawing it**, and it still appears in the *Change template* menu of the page that has it, but nobody new can choose it.
- **Editing restyles every page that uses it**, since a page points at the template by id. The version number goes up when the look changes (it is a counter, not a snapshot).
- **Delete** works only for a template nobody uses (the editor shows how many notebooks and pages do); one in use is refused, so use *Stop offering*.
- **Sections for the AI.** A template can also have up to 12 **sections** (writing areas), which is what lets the AI and voice notes write on it the way a person would, instead of treating the page as blank. A section is a region of the page with a label, an id, a short purpose (the AI reads it) and optional other names, and a kind: a **writing area** (text on lines, or at the top of a block), a **single line** (a title, a date), **rows** (each entry takes the next row, or the one it names: an hour, if the rows are hours) or **cells** (boxes in columns, such as days or cards; an entry can name a weekday or a day of the month). Rows can have a checkbox or a number marker. Each section can **print its own guides** (writing lines, row dividers and markers, cell borders) in a colour, so what is drawn and where text goes cannot drift apart. The template names which section a `#` title goes to, and may carry a short note to the AI on how to shape notes; without one the backend makes it from the sections. A `##` heading in a reply that matches a section's label (or other name) sends the text that follows into that section, and an hour or weekday at the start of an entry picks its row or cell. In the editor the preview shows the sections as dashed outlines.
- **Written on the paper.** A paper that has one colour in both themes looks the same in the light and the dark theme, so what people write on it follows the paper (dark writing on a light paper, light on a dark one), not the theme. A paper with colour pairs follows the theme.
- **More section kinds.** Besides the four above, a section can be a **box** (one printed box that holds text, code or both, with a placeholder shown until it is filled) or **spots** (up to 12 separate boxes, each with its own key, such as the bubbles of a mind map). Rows and cells can sit on lines with their own rule, and a *table* section has up to 8 named columns. A template can state **default sections** that a page starts with.

- Every change is in the [audit log](#audit-log).

### Built-in templates

The 15 built-in templates (Blank, Lined, Grid, Dotted, Daily, Weekly, Monthly, ContentPlan, Brainstorm, IdeaJournal, StudyNotes, Cornell, Research, ProjectPlan, TechNotes) are rows of `custom_templates` with a `built_in_key` (for example `cornell`). They are described in `Application/Templates/builtin-templates.json` (an embedded file, made once from the original drawings), and `BuiltInTemplateSeeder` adds any that are missing each time the API starts; it never overwrites a row, so what an admin changed stays.

- **Editable like any template.** An admin can restyle one, change its sections, and *Stop offering* it.
- **Not deletable.** Deleting a built-in is refused (`400`), since pages store its key.
- **Retired built-ins** keep working on the notebooks and pages that already use them, and can't be chosen for new ones. The usage count in the list includes pages that use a built-in by its key.
- **Pages are unchanged.** A page still stores a built-in as its enum value (`Page.Template`); the frontend finds the row by key. No data was migrated, only a `built_in_key` column was added.
- **The AI is told the same way for every template.** The prompt is built from the template's sections (`TemplateGuides.Describe`), so there is no per-template guide file.


## The admin demo

A visitor who is not an admin (a recruiter, a reviewer) can press **Explore the admin demo** on `/admin/sign-in`. The backend makes a **throwaway account** (`POST /api/auth/demo`: role `DemoAdmin`, a guest with no email and no guest token, so nothing can sign in to it again) and signs it in. A banner on every admin page says so and offers *Exit demo*.

| The demo can | The demo can't |
| --- | --- |
| Open every admin page: overview, live view, traffic, revenue, users, plans, templates, integrations, audit log | See an **email** (shown as `k***@gmail.com` in the users list, a user's page, subscriptions, payments and the audit log) or a **key** (only dots; a setting that looks like an address is masked too) |
| Search users by **name** (the search does not look at emails, which would give them away a letter at a time) | Give Pro, change a role, delete an account, sync from Stripe, save or test an integration (`403`, `Disabled in the demo.`) |
| Make **templates** (up to `Demo:MaxTemplates`), change or delete **its own**, and see all the others | Offer a template to everyone, or change, retire or delete a built-in or someone else's template |
| Use the notebooks like a guest on the Free plan (it has no Google account, so no AI, tasks or voice) | Be made an admin or a member, or turn anyone into a demo account |

- **It is cleaned up.** After `Demo:SessionHours` (24) the account, its notebooks and the templates it made are deleted by a background service (`DemoAccountCleanupService`, every `Demo:CleanupMinutes`), which keeps running even while the demo is off.
- **It is not counted.** Demo accounts are left out of the overview's user counts, sign-ups and the funnel; the users list shows them with a *Demo* badge so a real admin can delete one.
- **Where the rules live.** The backend decides everything: the `FullAdmin` authorization policy refuses the actions above before they run; masking is done on the way out by one MediatR pipeline step (`DemoPrivacyBehavior`), so a new admin answer can't forget it; the template rules are in the template handlers. The frontend only disables the buttons and shows the same message.
- **Switch it off** with `Demo:AdminEnabled` (the button disappears and `POST /api/auth/demo` answers `404`). Starting a demo is limited per network address, like guest sign-ups.

## Where the numbers come from

| Number | From | Note |
| --- | --- | --- |
| Sign-ups, notebooks, users, tasks, runs | The tables themselves | Exact |
| AI uses and task runs per day | `usage_events`, a log written in the same statement that takes a use | Only from when the log began. Limits are enforced from `ai_usage`, never from this log |
| Visits, page views, places, funnel's first step | `visitor_sessions`, `page_views` | Only from when tracking began |
| Subscribers | `subscriptions` | The state Stripe last reported |
| **Monthly recurring revenue** | `subscriptions.price_*` of every paid-up subscription, each spread over a month (a yearly price ÷ 12), added up by `RevenueCalculator` | The price Stripe reported, **not** `Plans:PaidPrice`. It is the list price: a coupon is not taken off. A paid-up subscription with no known price yet (one from before prices were kept) is not in it, and the page says how many |
| **Collected, refunded, net, failed payments, revenue per day** | `payments` (the ledger), added up by `RevenueCalculator` | Real money as Stripe reported it. Collected counts on the day an invoice was paid, a refund on the day it was made, so **net can be below zero** for a range. Only from when the ledger began; money in a currency other than `Plans:Currency` is left out and counted in a note |

## Not built yet

See [roadmap.md](roadmap.md#not-built-yet) for the reasons and order.

- **Tax and discounts.** A payment is recorded as charged (tax included, not split out), and monthly revenue is the list price (a coupon is not taken off). Money in a currency other than `Plans:Currency` is left out and reported, not converted.
- **A background image part** for templates, and a way to restore a built-in to its original look after it was edited.
- **More admin actions** (for example suspending an account, or resending a receipt) and a filter on the audit log by action.

## Trying it

1. Put your Google email in `Admin:Emails` in `backend/src/KaiNoteBook.Api/appsettings.json` and sign in with it; or set the role in the database.
2. Open <http://localhost:3000/admin>. A non-admin is sent to `/dashboard`.
3. For the master key, see [setup.md](setup.md#3-configure-the-backend).
4. To test payments you need a **non-admin** account (admins already have Pro and are never sent to checkout).
5. Use a current browser (Chrome, Edge, Firefox or Safari from the last few years): the pages use modern CSS, and an old Edge shows them without styles.

How to check each part by hand is in [testing.md](testing.md#checking-things-by-hand).

## Where the code is

| Part | Where |
| --- | --- |
| Admin API | `backend/src/KaiNoteBook.Api/Controllers/AdminController.cs`, `AdminTemplatesController.cs`, `TemplatesController.cs`, `IntegrationsController.cs`, `TrackController.cs`; the admin policy in `Authentication/AdminAuthorization.cs` |
| Templates | `Domain/Templates`, `Domain/Notebooks/ValueObjects/TemplateChoice.cs`; `Application/Commands/Templates`, `Queries/Templates`, `Templates/TemplateChoices.cs`; the editor in `frontend/components/admin/template-editor.tsx`, the drawing in `components/templates/custom-paper.tsx` |
| Admin queries | `Application/Queries/Admin` (overview, users, revenue, settings, live, traffic, integrations) |
| Visitor rules and tracking | `Application/Visitors/VisitorRules.cs`, `Application/Commands/Visitors` |
| Integrations rules | `Application/Integrations/IntegrationCatalog.cs`, `Application/Commands/Integrations` |
| Revenue | `Domain/Common/Money.cs`, `Domain/Billing` (`Subscription`, `Payment`, `SubscriptionPrice`, `RevenueCalculator`); the webhook handling in `Application/Commands/Billing`; the Stripe reading in `Infrastructure/ExternalServices/Payments/StripePaymentGateway.cs` |
| Reading the data | `Infrastructure/Persistence/AdminReadStore.cs`, `VisitorStore.cs`, `AdminAuditLog.cs` |
| Keys and live settings | `Infrastructure/Settings` (`ServiceSettings`, `AesGcmSecretProtector`, `ReloadableProxy`, `ExternalServiceFactories`, `ServiceProbe`), wired in `InfrastructureServiceCollectionExtensions.cs` |
| Places | `Infrastructure/ExternalServices/Geo/IpInfoGeoLocator.cs` |
| Realtime | `Api/Realtime` (`LiveViewHub`, `LiveViewNotifier`, `LiveViewBroadcaster`, `UserHub`, `UserNotifier`), `Api/Controllers/RealtimeController.cs`, `Infrastructure/Identity/RealtimeTicketService.cs`; the interfaces `ILiveNotifier` and `IUserNotifier` in Application; the browser side in `frontend/lib/realtime` and `components/admin/live-dashboard.tsx` |
| Admin demo | `Application/Demo` (`DemoOptions`, `DemoPrivacy`, `DemoPrivacyBehavior`, `DemoErrors`), `Application/Commands/Users` (`SignInAsDemoAdmin`, `PurgeDemoAccounts`), `Api/Authentication/AdminAuthorization.cs` (`FullAdmin` policy), `Infrastructure/Demo/DemoAccountCleanupService.cs`; the sign-in page `frontend/app/(auth)/admin/sign-in`, `components/auth/demo-admin-button.tsx`, `components/admin/demo-*.tsx` |
| Pages | `frontend/app/(admin)` |
| Building blocks | `frontend/components/admin`, `frontend/lib/admin` (`service.ts` reads, `actions.ts` changes) |
