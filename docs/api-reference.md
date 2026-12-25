# API reference

The backend's HTTP API (`backend/src/KaiNoteBook.Api/Controllers`). In development the API also publishes an OpenAPI document (see [OpenAPI](#openapi)).

- [Conventions](#conventions)
- [Auth](#auth)
- [Users](#users)
- [Notebooks](#notebooks)
- [Templates](#templates)- [Sharing](#sharing)
- [Files](#files)
- [Voice notes](#voice-notes)
- [AI](#ai)
- [Documents](#documents)
- [Billing](#billing)
- [Tracking](#tracking)
- [Admin](#admin)
- [Realtime](#realtime)
- [Scheduled tasks](#scheduled-tasks)
- [Status codes](#status-codes)
- [OpenAPI](#openapi)

## Conventions

- **Base URL:** `https://localhost:7238` in development. Every route starts with `/api`.
- **Authentication:** `Authorization: Bearer <JWT>`. Every endpoint needs it except the ones marked *anonymous*.
- **JSON:** camelCase property names. **Enums are strings** in PascalCase (`"Cornell"`, `"Edit"`, `"Restricted"`). Ids are GUIDs. Times are ISO 8601 with an offset.
- **Errors:** a failed request returns a status code and a **JSON string** as the body, a message written for the user (`"Notebook not found."`). An unexpected error (a crash, a database or provider that is down) returns `application/problem+json` instead: `{ type, title, status, detail, reference, traceId }`, where `detail` is a safe message and `reference` matches a line in the server log. Framework-made `400` responses for a badly formed body are problem+json too, with an `errors` object. See [Status codes](#status-codes).
- **Not found and no access look the same** (`404`) on purpose, so an id cannot be probed.
- **Calling it from the frontend:** use `backendApi()` in `frontend/lib/notebooks/api.ts`, which adds the token and turns an error body into an exception with that message.

Roles on a notebook: **View**, **Edit**, **Owner** (see [business-logic.md](business-logic.md#4-sharing-and-access)).

## Auth

| Method and path | Who | Body | Returns |
| --- | --- | --- | --- |
| `GET /api/auth/google/login?guestToken=&next=&origin=` | anonymous | | Redirects to Google. A guest's token, the return path and the origin the sign-in started from travel through the handshake |
| `GET /api/auth/google/callback` | anonymous | | Signs in, upgrades or creates the account, then redirects to the callback of the origin the sign-in started from (`<origin>` plus the path of `Frontend:CallbackUrl`; the main origin when it wasn't one of the allowed ones) with `?token=<JWT>&next=` |
| `POST /api/auth/guest` | anonymous | a JSON string: the guest token to reuse, or `null` | `{ userId, token, guestToken }`. Reuses the guest account for that token, or creates a new guest |
| `POST /api/auth/demo` | anonymous | | `{ userId, token, guestToken: null }`. Starts an [admin demo](admin-dashboard.md#the-admin-demo): a throwaway account with role `DemoAdmin`. `404` when `Demo:AdminEnabled` is off, `429` past the per-network limit |
| `GET /api/auth/options` | anonymous | | `{ adminDemo, adminDemoHours }`: whether the demo button works and how long a demo lasts |

The JWT claims: `sub` (user id), `role` (`Member`, `Admin` or `DemoAdmin`), `account_type` (`Google` or `Guest`), `email`, `name`, `picture`.

## Users

The signed-in user's own account. One anonymous route sits next to it: `GET /api/plans` returns `{ free: { notebooks, aiUsesPerMonth, taskRunsPerMonth }, paid: { ... }, paidPrice, currency, paymentsEnabled }`, the numbers from `appsettings.json` ([configuration.md](configuration.md#plans)), so the public pages can show them.

| Method and path | Body | Returns |
| --- | --- | --- |
| `GET /api/users/me` | | `{ id, accountType, name, email, avatarUrl, createdAt, notifyOnShare, notifyOnTaskRun, isAdmin }`. `isAdmin` is read from the database, so it is right even when the sign-in token is older than a role change |
| `GET /api/users/me/entitlements` | | `{ plan, complimentary, canUseAi, ai: { used, limit, resetsAt }, notebooks: { used, limit }, tasks: { used, limit }, taskRuns: { used, limit, resetsAt }, plans, subscription }`. `plan` is `Free` or `Paid`; a `limit` of `null` is unlimited; `tasks` is how many tasks exist against the most an account may have; `taskRuns` is the scheduled runs used this period; `plans` is the same as `GET /api/plans`; `subscription` is `{ status, currentPeriodEnd, cancelAtPeriodEnd, graceEndsAt }` (`status` is `Active`, `PastDue`, `Canceled` or `None`) or `null` when the user has never subscribed |
| `PATCH /api/users/me/notifications` | `{ notifyOnShare?, notifyOnTaskRun? }` (a field left out is unchanged) | The updated account |
| `DELETE /api/users/me` | | `204`. Permanently deletes the account and everything in it. A running subscription is cancelled first; if that fails the answer is `503` and nothing is deleted |

## Notebooks

| Method and path | Role | Body | Returns |
| --- | --- | --- | --- |
| `GET /api/notebooks?search=` | own | | The caller's notebooks, most recently changed first: `[{ id, title, emoji, cover: { preset, customImageKey }, template, customTemplateId, linkAccess, updatedAt, coverImageUrl }]` |
| `GET /api/notebooks/shared` | | | Notebooks others invited the caller to: `[{ notebook, role }]`. A guest gets `[]` |
| `GET /api/notebooks/{id}` | any access | | `{ notebook, role }`, or `404` |
| `POST /api/notebooks` | | `{ title, template, customTemplateId?, coverPreset?, coverImageKey? }` | The notebook. `402` at the plan's notebook limit. `customTemplateId` is an admin-made template (then `template` is `Blank`); `400` if it doesn't exist or isn't offered |
| `PATCH /api/notebooks/{id}` | owner | `{ title }` | The notebook |
| `DELETE /api/notebooks/{id}` | owner | | `200`. Deletes pages, elements, shares and files |
| `GET /api/notebooks/{id}/invite-preview` | **anonymous** | | `{ title, emoji, ownerName }` for the sign-in page of an invite link |
| `GET /api/notebooks/{id}/content` | any access | | `{ pages: [{ id, position, template, customTemplateId, slots }], elements: [...], customTemplates: [...] }`, where `customTemplates` are the admin-made templates the notebook's pages and default use, even retired ones (the offered ones come from `GET /api/templates`) |
| `POST /api/notebooks/{id}/content` | edit | `{ pages?, deletedPageIds?, upserts?, deletedElementIds? }` | `200`. Applies the batch in one transaction |
| `PUT /api/notebooks/{id}/pages/{pageId}/slots/{key}` | edit | `{ label?, hidden, offsetX, offsetY }` | The page. With no label, hidden false and zero offsets, the slot goes back to the template's default |

Save request details: `pages` is `[{ id, position, template, customTemplateId? }]` (pages not yet known are created; a page uses an admin-made template when `customTemplateId` is set, which must be offered or already used by the notebook, else the whole save is refused with `400`); `upserts` is `[{ id, pageId, type, x, y, width, height, zIndex, dataJson }]` (new ids are created, existing ones updated); ids that do not belong to the notebook are skipped.

Limits: a notebook title is 1 to 80 characters; an element's `dataJson` is at most 200,000 characters; a slot label at most 80 characters, an offset within ±2000, at most 64 slots per page.

## Templates

| Method and path | Role | Returns |
| --- | --- | --- |
| `GET /api/templates` | anyone (no sign-in) | Every page template on offer (published only), **including the 15 built-ins**, in `[{ id, name, description, category, emoji, version, published, builtInKey, spec }]` (`builtInKey` is null for admin-made ones). `spec` is `{ background, layers, zones, titleZone, defaultZones, guidance }`. A layer is `{ kind, key, x, y, width, height, color, fill, spacing, thickness, radius, text, fontSize, bold, align, opacity, dashed, rotation, tracking, uppercase, mono, shadow, from, to, movable }` with `kind` `Lines`, `Grid`, `Dots`, `Box`, `Ellipse`, `Connector` or `Label`; a colour is `#rrggbb`, `#rrggbbaa` or a `light|dark` pair. A zone (a writing section) is `{ id, label, aliases, purpose, kind, sit, x, y, width, height, count, columns, gap, rule, inset, top, marker, keys, firstKey, maxSize, center, guides, color, opacity, accent, inverse, placeholder, accepts, tableColumns, spots }` with `kind` `Flow`, `Field`, `Rows`, `Cells`, `Box` or `Spots`. `titleZone` is a zone id or `null`, `guidance` a note to the AI or `null` |

The admin side is under [Admin](#admin).

## Sharing

| Method and path | Role | Body | Returns |
| --- | --- | --- | --- |
| `GET /api/notebooks/{id}/share` | owner | | `{ linkAccess, owner: { email, name, avatarUrl }, people: [{ email, role, name, avatarUrl }] }` |
| `POST /api/notebooks/{id}/share` | owner | `{ emails[], role, notify = true, message? }` | The number of people invited or updated. Up to 20 emails and a 500-character message. `403` for a guest (no email of their own) |
| `PATCH /api/notebooks/{id}/share/people` | owner | `{ email, newRole? }` | `200`. A `newRole` of `null` removes the person |
| `PATCH /api/notebooks/{id}/link-access` | owner | `{ access }` (`Restricted`, `View`, `Edit`) | `200` |

## Files

Files never pass through the API; see [business-logic.md](business-logic.md#5-files-and-uploads).

| Method and path | Role | Body | Returns |
| --- | --- | --- | --- |
| `POST /api/notebooks/cover-upload` | | `{ contentType, size }` | `{ key, url, contentType }`: upload the file with `PUT` to `url`, then pass `key` as `coverImageKey` when creating the notebook |
| `POST /api/notebooks/{id}/assets/upload` | edit | `{ kind (Image or File), name, contentType, size }` | `{ key, url, contentType }` |
| `GET /api/notebooks/assets?key=&download=&info=` | any access to the notebook the key belongs to | | `{ url, size, contentType }`: a signed URL to read the file. `info=true` includes size and type; `download` is a file name to save it under |

The frontend serves these as `/api/assets?key=…`, which redirects to the signed URL.

## Voice notes

| Method and path | Role | Body | Returns |
| --- | --- | --- | --- |
| `POST /api/notebooks/{id}/voice/session` | edit | | `{ token, expiresAt }`. Takes one AI use. `403` for a guest, `402` when none are left, `503` when not configured |
| `POST /api/notebooks/{id}/voice/transcribe?lang=` | edit | the raw WAV file (16 kHz mono, at most 2 MB), header `X-Voice-Token: <token>` | `{ text }` |

## AI

| Method and path | Body | Returns |
| --- | --- | --- |
| `POST /api/ai/chat` | `{ mode ("chat" or "write"), notebookId, pageId, messages: [{ role, content, selection? }], documents?: [{ name, text, truncated }] }` | A stream of newline-delimited JSON events (below) |
| `POST /api/ai/explain` | `{ selection: { text, images[] }, documents?: [{ name, text }] }` | `{ text }`: a note of about 45 words |

`selection` is `{ text, images[] }`, where images are `data:image/jpeg|png|webp;base64,…` URLs.

**Chat events** (one JSON object per line, content type `application/x-ndjson`):

| Event | Meaning |
| --- | --- |
| `{ "t": "text", "v": "…" }` | A piece of the reply |
| `{ "t": "tool", "name", "label" }` | A step the agent is taking, for a status line |
| `{ "t": "op", "op": { … } }` | A change to apply to the page (add, update, delete, create page, drawing) |
| `{ "t": "error", "message" }` | The run failed after it started |
| `{ "t": "done" }` | The run finished |

A problem found **before** the first event (no access, invalid input, a plan limit, AI not configured) is an ordinary error status instead, so the client can tell it from a failure mid-stream.

## Documents

Reads the text of a document for the AI chat. Nothing is stored. Any signed-in user, guests included. Rate-limited (`RateLimiting:Documents`).

| Method and path | Body | Returns |
| --- | --- | --- |
| `POST /api/documents/extract` | Form data with a `file` field: a PDF, `.docx` or text file (`.txt .md .markdown .csv .json`), up to 5 MB | `{ id, name, pages, text, truncated }`. A PDF's text has `--- Page n ---` markers; text beyond 400,000 characters is cut and `truncated` is `true` |
| `POST /api/documents/extract-stored` | `{ key, name }`: the key of a file uploaded into a notebook the caller can open | The same |

Errors: `400` no file; `404` the key is not a notebook file, the caller cannot open it, or it is gone; `413` too large (5 MB uploaded, 25 MB stored); `415` not a PDF, Word or text file; `422` no readable text (for example a scanned PDF) or damaged/encrypted; `503` storage unavailable.

## Billing

Paying for the Pro plan through Stripe (see [external-services.md](external-services.md#stripe-payments)). The three signed-in routes are rate-limited like creating things (`RateLimiting:Create`).

| Method and path | Auth | Body | Returns |
| --- | --- | --- | --- |
| `POST /api/billing/checkout` | signed in | | `{ url }`: Stripe's hosted payment page; the browser goes there. `403` for a guest, `409` if the user already has Pro, `503` if payments are not set up or Stripe is down |
| `POST /api/billing/portal` | signed in | | `{ url }`: Stripe's page to change the card, see invoices or cancel. `404` if the user has no subscription yet |
| `POST /api/billing/confirm` | signed in | `{ checkoutId }` | `200`. Reads a checkout the user has just come back from, so Pro is on at once. `404` for an unknown checkout or one that belongs to someone else, `400` if it was not completed |
| `POST /api/billing/webhook` | anonymous, **signed** | Stripe's event, as sent | `200`. Applies `customer.subscription.created`, `.updated` and `.deleted` (status, period, price), writes `invoice.paid` and `invoice.payment_failed` to the payment ledger and records a `charge.refunded` against its invoice (see [admin-dashboard.md](admin-dashboard.md#revenue-from-the-payment-ledger)); ignores other events. Repeating or reordering events is harmless. `400` without a valid `Stripe-Signature`; an error if Stripe can't be reached to resolve a refund (Stripe then sends it again) |

The webhook has no sign-in: it is trusted only if its `Stripe-Signature` header verifies against `Stripe:WebhookSecret`. The same notification arriving twice, or an older one arriving late, changes nothing.

## Tracking

How the site counts visitors (see [security.md](security.md#privacy-and-deletion) for what is and is not kept).

| Method and path | Auth | Body | Returns |
| --- | --- | --- | --- |
| `POST /api/track` | anonymous | `{ path, referrer?, heartbeat }` | `204` always, whether or not the visit was counted (a robot, the admin area or an odd path is quietly left out), so nothing can be probed through it. `path` is the page; `referrer` is where the visitor came from (sent with the first page of a visit); `heartbeat: true` only says the visitor is still there and is not a page view. A malformed body is `400`; rate limited (`RateLimiting:Track`) |

A visit is one anonymous visitor from their first page until 30 minutes without a sign of life. The frontend's `VisitTracker` (in the root layout) sends a page view on every route change and a heartbeat every 30 seconds while the tab is visible.

## Admin

Platform numbers for the admin area, and the editor for the outside services' keys. Every route needs the **Admin** policy: no token is `401`, a signed-in user who is not an admin is `403`. The policy checks the user's role **in the database**, not the token's role claim, so a demotion takes effect at once. Responses hold counts and account details only, never notebook content. Apart from the actions below (each written to the audit log) and the integrations `PUT`, everything is read-only. The pages are described in [admin-dashboard.md](admin-dashboard.md).

| Method and path | Returns |
| --- | --- |
| `GET /api/admin/overview?from=&to=&compare=` | `from` and `to` are days (`yyyy-MM-dd`, UTC, both included). Left out: the last 30 days. A backwards range is swapped, a future end is clamped to today and a range is at most 366 days; a bad date is `400`. `compare` is `previous` (default: the same number of days right before), `year` (the same dates a year earlier, same length) or `none`. Returns `{ from, to, current, compareFrom, compareTo, previous, previousDays, days, users, googleUsers, guests, admins, notebooks, scheduledTasks, enabledScheduledTasks, stuckRuns, activeSubscribers, pastDueSubscribers, monthlyRecurringRevenue, currency, system }`. `current` and `previous` are `{ signups, notebooksCreated, aiUses, taskRuns, runs, failedRuns }`; `days` and `previousDays` are one `{ day, signups, aiUses, taskRuns, runs }` per day, with empty days filled in, so the n-th day of one lines up with the n-th of the other. With `compare=none`, `compareFrom`, `compareTo`, `previous` and `previousDays` are `null`. The rest is how things stand now. `aiUses` and `taskRuns` come from the `usage_events` log, so they count only from when it began |
| `GET /api/admin/users?search=&accountType=&role=&plan=&sort=&page=&pageSize=` | `{ items, page, pageSize, total }`. `search` is part of an email or name; `plan` is `free` or `pro`; `sort` is `newest`, `oldest` or `email`; a page is at most 100. Each item has `{ id, email, name, accountType, role, plan, subscriptionStatus, createdAt, notebooks, tasks }` |
| `GET /api/admin/users/{id}` | One user for support: account, plan, subscription, usage this period and recent runs. Also `complimentary` (Pro without paying: an admin, or given Pro), `complimentaryProUntil` (when a Pro plan an admin gave ends, or `null`), `adminFromList` (the address is on `Admin:Emails`) and `adminByHand` (an admin made them one). `404` if unknown |
| `GET /api/admin/revenue?from=&to=&compare=` | Real revenue from the payment ledger. Same `from`, `to` and `compare` as the overview. Returns `{ from, to, compareFrom, compareTo, currency, current, previous, days, previousDays, monthlyRecurringRevenue, mrrAfterEndings, subscriptionsNotCounted, paymentsInOtherCurrency, active, pastDue, endingAtPeriodEnd, canceledLast30Days, paymentsEnabled, paymentsTestMode, subscriptions, recentPayments }`. Money is a plain number in whole units of `currency` (`Plans:Currency`). `current` and `previous` are `{ gross, refunded, net, payments, failedPayments }` for the range and the compared range (`gross`: invoices paid in it; `refunded`: refunds made in it; `net` = `gross` − `refunded` and **can be negative**; `previous` and `previousDays` are `null` with `compare=none`); `days` and `previousDays` are `{ day, gross, refunded, net }` per day, empty days filled in. `monthlyRecurringRevenue` adds up each paid-up subscription's price spread over a month; `mrrAfterEndings` leaves out those set to end. `subscriptionsNotCounted` is paid-up subscriptions with no known price (or a price in another currency), and `paymentsInOtherCurrency` is ledger lines in the range in another currency; neither is in the figures. `subscriptions` are `{ userId, email, status, currentPeriodEnd, cancelAtPeriodEnd, updatedAt, price }` with `price` `{ amount, currency, interval, intervalCount, quantity, monthlyAmount }` or `null`; `recentPayments` are the latest 50 ledger lines `{ invoiceId, email, status, amount, refunded, currency, at }` (`status` is `Paid` or `Failed`), whatever the range |
| `GET /api/admin/settings` | The plan and scheduler settings from `appsettings.json`, read-only |
| `POST /api/admin/revenue/sync` | Catches the app up with Stripe: for each subscription (up to 200, most recently changed first) reads the customer's subscription, invoices and refunds from Stripe and fills in the price and the payment ledger where they are missing. Returns `{ checked, subscriptionsUpdated, paymentsAdded, refundsRecorded, failed, more }`. Safe to repeat (a second run changes nothing). `503` when payments are not set up. Written to the audit log as `payments.synced`. Rate limited like creating things |
| `POST /api/admin/users/{id}/pro` | Body `{ days }` (1 to 3650). Gives the user the Pro plan for that long without paying, replacing an earlier gift; they are told. `204`. `404` unknown user; `400` with a message for days out of range or a guest. Audit `user.pro_granted`. Rate limited like creating things |
| `DELETE /api/admin/users/{id}/pro` | Takes back a Pro plan an admin gave, at once. `204`, also when none was given (then nothing is logged). A plan the user pays for is not affected. Audit `user.pro_revoked` |
| `PUT /api/admin/users/{id}/role` | Body `{ role: "Admin" \| "Member" }`. Makes the user an admin by hand, or takes the role away. `204`. `400` with a message for your own role, a role that comes from `Admin:Emails` (taken away only by removing the address there) or making a guest an admin; `404` unknown user. Same role as now is `204` and not logged. Audit `user.role_changed` |
| `DELETE /api/admin/users/{id}` | Permanently deletes the account and everything it owns, the same use case as the user's own delete (a subscription is ended at Stripe first; if that fails nothing is deleted). `204`. `400` for yourself or an admin (remove the role first); `404` unknown user. Audit `user.deleted`, which keeps only the id |
| `GET /api/admin/audit?take=` | The latest admin actions, newest first: `[{ at, actor, action, target, detail }]` (`take` default 100, at most 500). `action` is `integration.changed`, `payments.synced`, `user.pro_granted`, `user.pro_revoked`, `user.role_changed`, `user.deleted`, `template.created`, `template.updated`, `template.published`, `template.unpublished` or `template.deleted`; `target` is the setting key, `stripe`, a user id or a template id; `detail` is short and never a value |
| `GET /api/admin/templates` | Every template, drafts and retired ones too: `[{ template, usage: { notebooks, pages, inUse }, updatedAt }]`, with `template` as in `GET /api/templates` |
| `GET /api/admin/templates/{id}` | One template in that shape, or `404` |
| `POST /api/admin/templates` | Body `{ name, description?, category, emoji, spec }` (`category` is `basic`, `planners`, `creators`, `learning` or `developers`). Makes a **draft**. `400` with a readable message when anything is out of range (a region outside the 816 × 1056 page, a colour that isn't written as `#rrggbb`, more than 100 parts...). Audit `template.created`. Rate limited like creating things |
| `PUT /api/admin/templates/{id}` | Same body. Changes the template; every page using it looks different at once. The `version` goes up only when the look changed. `404`/`400` as above. Audit `template.updated` |
| `POST /api/admin/templates/{id}/publish` | Body `{ published: true \| false }`. Offers it to everyone, or retires it (pages that use it keep drawing it). Returns the template. Audit `template.published` / `template.unpublished` |
| `DELETE /api/admin/templates/{id}` | `204` for a template nobody uses; `400` for a built-in; `400` with how many notebooks and pages use it otherwise (retire it instead); `404` unknown. Audit `template.deleted` |
| `GET /api/admin/live` | The Live View as of now: `{ at, visitorsNow, sessionsToday, pageViewsToday, signupsToday, pageViewsPerMinute, behavior, locations, geoConfigured }`. `visitorsNow` is distinct visitors seen in the last 5 minutes; `pageViewsPerMinute` has a `{ minute, views }` bar for each of the last 30 minutes (zeros filled in); `behavior` is `{ browsing, inNotebook, onPricing, usingAi }` for the last 10 minutes (the first three are visitors, by the page they are on; `usingAi` is signed-in users who used the AI); `locations` is `{ countryCode, country, city, latitude, longitude, visitors }` per place for the last 10 minutes, for the map. Days are UTC |
| `GET /api/admin/traffic?from=&to=&compare=` | Same `from`, `to` and `compare` as the overview. Returns `{ from, to, current, compareFrom, compareTo, previous, previousDays, days, topPages, topReferrers, topCountries, topCities, funnel, geoConfigured }`. `current` and `previous` are `{ sessions, pageViews }`; `days` and `previousDays` are `{ day, sessions, pageViews }` per day; the top lists have 10 entries (`{ name, count }` for pages and referring sites, `{ countryCode, country, city, sessions }` for places). `funnel` is `{ visits, signups, createdNotebook, usedAi, subscribed }`: visits in the range, then the accounts created in the range (admins left out) and how many of them made a notebook, used the AI and subscribed |
| `GET /api/admin/integrations` | `{ canStoreSecrets, services, recentChanges }`. `canStoreSecrets` is false while the backend has no `Integrations:MasterKey`. Each service is `{ id, name, description, configured, fields }` and each field `{ key, label, secret, required, source, value, prefix }`: `source` is `Unset`, `Configuration` or `Database`; for a secret `value` is **only its last four characters behind dots** (`••••m7ms`), for a plain setting it is the value; `prefix` is what a valid value starts with, if it has to. `recentChanges` is the latest `{ at, actor, action, target, detail }` (`detail` is `set` or `reset`; never the value) |
| `PUT /api/admin/integrations/{serviceId}` | Body `{ values: { "<configuration key>": "<value>" } }`. A value sets that setting; `""` removes the saved value so the configuration applies again; `null` or a key left out leaves it alone. Takes effect at once, with no restart. Returns the updated service. `404` for an unknown service; `400` with a message for a key that is not one of the service's, a value that is too long (400 characters), has spaces or line breaks, a bad model name or sender address, a Stripe value with the wrong start (`sk_`, `price_`, `whsec_`), or a secret when there is no master key. A request with any bad value changes nothing. Rate limited like creating things (`RateLimiting:Create`) |
| `POST /api/admin/integrations/{serviceId}/test` | `{ ok, message }`: one harmless request to the provider with the **saved** settings. `404` for an unknown service. The message never contains a key. Some providers count it as one use. Rate limited like creating things |

## Realtime

Two SignalR hubs push to the browser; the pages are described in [admin-dashboard.md](admin-dashboard.md#realtime-with-signalr). A browser can't read the HttpOnly session cookie, so it first gets a **ticket** and connects with WebSockets only (`?access_token=<ticket>`).

| Method and path | Auth | Returns |
| --- | --- | --- |
| `POST /api/realtime/ticket` | signed in (Bearer JWT); rate limited like creating things | `{ ticket }`: `userId.expiry.signature`, valid for 2 minutes, accepted **only** on `/hubs/...` (a `401` anywhere else) |
| `/hubs/live` (SignalR) | the **Admin** policy, checked in the database when the connection opens (`403` for others) | The server calls `live` with a snapshot shaped like `GET /api/admin/live`, `activity` with one feed line `{ at, kind, message }` (`kind` is `Visit`, `Signup` or `Subscription`) and `history` with the last 20 lines when you connect |
| `/hubs/me` (SignalR) | any signed-in user; each user only receives their own | The server calls `event` with `{ at, kind, message, path }`: `kind` is `TaskRun` (a scheduled task finished or failed), `NotebookShared` (someone shared a notebook with you, whether or not an email is sent) or `PlanChanged` (Pro started, a payment failed or went through again, the subscription ended); `path` is where in the app to look, or `null` |

Enums are sent as strings, as in the rest of the API. Notices are not stored: a user who is not connected when it happens does not get it later.

## Scheduled tasks

| Method and path | Body | Returns |
| --- | --- | --- |
| `GET /api/tasks` | | The caller's tasks, newest first |
| `GET /api/tasks/{id}` | | One task, or `404` |
| `POST /api/tasks` | a task draft (below) | The task. `403` for a guest; `400` at the account's task cap (`Scheduler:MaxTasksPerUser`). Making a task never uses a run; running it does |
| `PUT /api/tasks/{id}` | a task draft | The updated task |
| `PATCH /api/tasks/{id}/enabled` | `{ enabled }` | The task (paused or resumed) |
| `DELETE /api/tasks/{id}` | | `200` |
| `POST /api/tasks/{id}/run` | `{ countAsNextRun = false }` | `202` and the queued run; it uses one task run. `402` when the plan's runs for the period are used up; `409` if the task is already running |
| `GET /api/tasks/runs?taskId=&limit=50` | | The caller's runs, newest first |
| `GET /api/tasks/runs/{runId}` | | One run |

**Task draft:** `{ name, instructions, cron, timeZone, destination: { kind, notebookId?, title? }, template, notifyByEmail = true }`. `kind` is `Existing` (needs `notebookId`), `New` (needs `title`) or `PerRun` (needs `title`, the name each run's notebook starts with). `cron` is five fields, runs at least `Scheduler:MinIntervalMinutes` (default 15) apart. `timeZone` is an IANA id such as `Europe/Helsinki`.

**Task:** the draft's fields plus `id`, `status` (`active` or `paused`), `destination` with an `emoji`, `nextRunAt`, `lastRunAt`, `lastStatus`, `lastError`, `createdAt`.

**Run:** `{ id, taskId, taskName, trigger (Schedule or Manual), status (Queued, Running, Succeeded, Failed), startedAt, finishedAt, durationMs, summary, error, notebookId, notebookTitle, pageId, changes, steps: [{ label, url, at }], createdAt }`. A run that stopped reporting back is shown as failed.

## Status codes

| Code | When |
| --- | --- |
| `200` / `204` | Success |
| `202` | A task run was queued |
| `400` | Invalid input |
| `401` | No or expired token; a voice session that is missing or expired |
| `402` | A plan limit: AI uses, notebooks or tasks |
| `403` | No permission, or a guest using a Google-only feature |
| `404` | Not found, or no access |
| `409` | The task is already running |
| `413` | Upload, request body or audio too large |
| `429` | Too many requests (a rate limit, with a `Retry-After` header in seconds and a message), or a provider is busy |
| `502` | The AI provider failed |
| `500` | An unexpected error (problem+json with a `reference`) |
| `503` | AI, voice or storage is not configured |

## OpenAPI

In the Development environment the API serves its OpenAPI document at `/openapi/v1.json` (`app.MapOpenApi()` in `Program.cs`). It lists the routes and request records but not the user-facing error messages, which are in this page and in [business-logic.md](business-logic.md).
