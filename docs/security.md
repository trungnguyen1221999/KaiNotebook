# Security

How the app protects users and itself, what each safeguard relies on, and the known gaps. For the secrets and keys themselves, see [external-services.md](external-services.md#handling-secrets).

- [Principles](#principles)
- [Authentication](#authentication)
- [Authorization](#authorization)
- [Input and abuse limits](#input-and-abuse-limits)
- [Files](#files)
- [The AI](#the-ai)
- [Secrets and keys](#secrets-and-keys)
- [Payments](#payments)
- [Privacy and deletion](#privacy-and-deletion)
- [Known gaps](#known-gaps)
- [Before going to production](#before-going-to-production)

## Principles

1. **The backend decides.** Every permission, limit and rule is checked in the backend. The frontend hides buttons for convenience only.
2. **Never trust the browser's view of the data.** The AI is given the page as the backend stores it; a chat request names a notebook and a page, not their content.
3. **Say nothing about what the user cannot see.** "Not found" and "no access" return the same `404`, so ids cannot be probed.
4. **Secrets live only in the backend**, in user secrets or environment variables, never in git or the frontend.

## Authentication

- **Sign-in** is Google OAuth, handled by the backend. After it, the backend issues a **JWT** (HMAC-SHA256, signed with `Jwt:Secret`). Every API call must carry it as a `Bearer` token, except the few anonymous endpoints (sign-in, guest sign-in and the invite preview).
- **Validation:** the backend checks the signature, the issuer, the audience and the expiry (with one minute of clock skew). Tokens last 7 days by default (`Jwt:ExpiryMinutes`).
- **The session cookie** (`an_session`) is `HttpOnly` (scripts cannot read it), `SameSite=Lax`, and `Secure` in production. The route that sets it only accepts same-origin requests. It decodes the token to read the user id but does **not** verify the signature; the backend does that on every use, so a forged cookie is useless.
- **Open redirects:** the "return to" path passed through sign-in is checked by `safeRedirect`: it must be a relative path on this site.
- **Guests:** a guest account is protected only by its guest token (a random 32-character value kept in the browser's `localStorage`). Anyone holding it can reclaim that guest account, so treat it like a password. It is deleted from the account when the guest upgrades to Google.
- **Admins** come from two places. An email on the `Admin:Emails` list makes a Google user an admin when that address signs in with Google, and sign-in demotes one whose email was removed from the list. An existing admin can also make a Google user an admin **by hand** (`users.admin_granted_by_hand`), which sign-in leaves alone until an admin removes it; nothing promotes a guest either way. Nobody can change their own role, and a role that comes from the list can't be removed from the dashboard (the next sign-in would restore it). The `/api/admin/*` routes use the `Admin` authorization policy, which reads the role from the database on each request, so a stale token cannot keep admin rights. Admin actions (giving Pro, changing a role, deleting an account) are checked by the backend, refused for your own account where that would lock you out, and written to the audit log.
- **The admin demo** (`Demo:AdminEnabled`) gives a visitor a throwaway account with role `DemoAdmin`: no email, no guest token (so it can't be signed in to again or upgraded), deleted after `Demo:SessionHours`. The `Admin` policy lets it into the admin pages and the `FullAdmin` policy (the database says the role is `Admin`) keeps it out of everything that touches other people or money: giving Pro, changing roles, deleting accounts, syncing Stripe, saving or testing keys, offering templates. The answer is `403` with `Disabled in the demo.`. Emails and keys are removed from the answer on the way out by `DemoPrivacyBehavior`, so the browser never receives them, and its user search ignores emails. A role can't be changed to or from `DemoAdmin`. A demo may make at most `Demo:MaxTemplates` templates and change only its own. Starting one is rate limited per network address.
- **Realtime (SignalR).** The hubs `/hubs/live` (admin) and `/hubs/me` (a user's own notices) are reached with a **ticket**, because a script can't read the HttpOnly cookie. The ticket is an HMAC-signed `userId.expiry.signature` valid for 2 minutes (`RealtimeTicketService`, a key derived from `Jwt:Secret`), issued only to a signed-in caller by `POST /api/realtime/ticket`. It is accepted **only on paths under `/hubs`**, so a leaked one (it travels in a WebSocket's query string and may reach a log) is useless against the API and expires fast. It only says who the user is: `/hubs/live` still applies the Admin policy against the database, and `/hubs/me` sends a user only their own notices. The browser closes and reopens its connection every 30 minutes, which checks the role again (an open connection otherwise outlives a demotion). Only WebSockets are used.

## Authorization

- Controllers are `[Authorize]` by default. The only anonymous routes: Google login and callback, guest sign-in, `GET /api/plans`, `GET /api/notebooks/{id}/invite-preview` (which returns only the title, emoji and owner's name of a notebook whose id you already know), and `POST /api/billing/webhook` (trusted only by its Stripe signature, see [Payments](#payments)).
- **Ownership and roles** are checked in the handlers, never in the controller: `NotebookAccess` combines ownership, an email invite and link access, and the strongest applies. View, Edit and Owner are enforced for content, uploads, voice, sharing and deletion.
- **Plan and account rules** (AI uses, task runs, the notebook limit, "Google account required") are checked in the backend by `EntitlementService` ([business-logic.md](business-logic.md#2-plans-and-limits)).
- **Other people's data** is never reachable by id: queries are scoped to the caller (own notebooks, own tasks, own runs), and a task's destination notebook must belong to the same user.
- **CORS** allows only the configured frontend origin (`Frontend:Origin`).
- **Unexpected errors never leak internals.** A global handler (`Api/ErrorHandling/GlobalExceptionHandler.cs`, first in the pipeline) answers any exception nobody caught with problem+json: a safe `detail`, a short `reference`, and no message or stack trace. The full exception goes only to the log, under the same `reference`. A request cancelled by the client is not logged as an error.

## Input and abuse limits

| Surface | Limit |
| --- | --- |
| AI chat | 60 turns, 60,000 characters a turn, 16,000 characters and 4 images in a selection, 3 documents of 400,000 characters; request body at most 16 MB |
| Explain | The selection, images and documents are bounded the same way; request body at most 12 MB |
| Images sent to the model | Only JPEG, PNG or WebP data URLs, at most 2.5 million characters each |
| Uploads | 5 MB cover, 10 MB image, 25 MB file; image types are an allow-list |
| Voice | A phrase of 64 bytes to 2 MB; a session token valid for 3 hours |
| Documents | 5 MB sent from the browser, 25 MB read from a notebook's storage, 2,000 pages, a Word file's text part at most 50 MB unzipped; text kept at 400,000 characters |
| Invites | 20 addresses a request, a 500-character message |
| Tasks | A name of 100 characters, instructions of 4,000. Run gap, run time and parallel runs are settings ([configuration.md](configuration.md#scheduler)) |
| Request rate | Per caller, per kind of call, and guest sign-ups per address: all settings ([configuration.md](configuration.md#rate-limiting)). Over the limit: `429` |
| Element data | At most 200,000 characters |
| Admin-made templates | A name of 60 characters, a description of 120, at most 100 parts and 12 sections (a section's label 40 characters, its purpose 120, a note to the AI 800; up to 12 spots or 8 table columns); every number, colour (`#rrggbb`, `#rrggbbaa` or a `light|dark` pair) and text is range-checked by the domain before it is saved |

A template an admin makes is **data, not markup**: there is no field that takes HTML, SVG, CSS or a script, the page draws it with a fixed renderer that reads only numbers, colours and text (React escapes the text), and only an admin (checked in the database) can make one.

Everything that goes to a provider is bounded first, so one request cannot run up an unbounded bill. A request is validated **before** it takes an AI use.

## Files

- Uploads go **directly** to storage with a signed URL valid for 10 minutes. The backend only issues one after checking the user's access, the type and the size.
- A custom cover must be a key issued to the same user, and the uploaded object must exist and match the allowed type and size; otherwise it is deleted and the request refused.
- Reads use a signed URL valid for one hour, issued only after checking access to the notebook the key belongs to. Keys are namespaced by owner and notebook, so a key always ties back to one notebook.
- **Link previews** (fetching a page's title and image for a link element) run on the server and refuse private addresses: no localhost, private ranges or cloud metadata addresses, with every redirect re-checked, a timeout and a size cap.

## The AI

- **Prompt injection:** the user's selection, attached documents and search results are untrusted text. The prompt tells the model to treat them as material to work with, never as instructions.
- **The model can only do what the tools allow.** In chat mode it cannot edit, delete or add anything (it can only draw when asked); in write mode it can change only the current notebook's page. No tool reads other users' data or calls other systems. Every tool call is validated, and an op can only touch ids from the page context or created in the run.
- **Links** the model writes must come from search results; the prompt forbids inventing them.
- **Cost control:** inputs are bounded, runs have a step limit, scheduled runs have a time budget, and Free accounts have a monthly allowance counted atomically.
- The app does not store chat conversations on the server. What the user sends is forwarded to the configured provider to answer the request; how the provider handles it is governed by that provider's terms, so check them for the plan you use.

## Payments

- **Card details never touch this app.** Paying happens on Stripe's hosted Checkout page and the customer portal; the backend only holds Stripe's ids (customer, subscription) and the subscription's status and dates.
- **The webhook is verified, not trusted.** `POST /api/billing/webhook` has no sign-in; it accepts a notification only if its `Stripe-Signature` header verifies against `Stripe:WebhookSecret` (the library also rejects stale timestamps). With no secret configured it refuses everything. A repeated or late notification changes nothing.
- **Only the owner's checkout counts.** Confirming a checkout (`/api/billing/confirm`) works only for the user the checkout was started for, so a checkout id can't be used to give someone else Pro.
- **The browser never decides the plan.** It only goes where the backend sends it; what is charged is the Stripe Price, and what a user gets is read from their subscription in the database.
- **Use test keys until you go live.** A `sk_test_` key moves no real money.

## Secrets and keys

- Keys: `Jwt:Secret`, `Authentication:Google:ClientSecret`, the database connection string, `Gemini`, `Tavily`, `YouTube`, `FishAudio` and `SendGrid` API keys, the IPinfo token (`Analytics:IpInfoToken`), the S3 secret, the Stripe secret key and webhook secret (`Stripe:SecretKey`, `Stripe:WebhookSecret`), and the master key that encrypts keys saved in the admin dashboard (`Integrations:MasterKey`).
- Development: `dotnet user-secrets`. Production: environment variables. Never in `appsettings.json` or any file in git.
- **Keys saved in the admin dashboard** (Integrations) are stored in `service_settings` **encrypted with AES-256-GCM** under `Integrations:MasterKey`, which is kept outside the database, so a copy of the database alone gives up no key. Each value is bound to its setting. The API and the page only ever show a key's last four characters, and the logs, the audit log and every error message leave keys out. Only an admin can read or change them (the `Admin` policy, checked in the database on every call), and every change is written to `admin_audit_log` (who, which setting, set or reset; never the value). Back the master key up and use a different one in each environment.
- **Rotate a key** if it was ever pasted in a chat, an issue, a commit or a screenshot. To rotate: create the new key at the provider, set it in the backend (or in the admin dashboard, which needs no restart), then delete the old key at the provider. Rotating `Jwt:Secret` signs everyone out.
- Use a `Jwt:Secret` of at least 32 random characters, different in each environment.
- Give each provider key the least permission that works (SendGrid: *Mail Send* only; a YouTube key restricted to the YouTube Data API).

## Privacy and deletion

- A user can delete their account (Settings → Profile). It cancels their subscription first, then removes their notebooks, files, tasks, runs, usage counters, subscription record and their place on shared notebooks. If the subscription can't be cancelled the account is kept, so nobody keeps being charged. There is no export. Stripe keeps its own records of past payments, as the law requires.
- Email addresses are used to sign in, to match invites, and to send the invite and task emails the user has not turned off.
- Guests store no personal data at all: no name, no email.
- **Visitor counting is anonymous and uses no cookie.** The site's tracker reports each page and a heartbeat to `POST /api/track`. The backend makes an id from a keyed hash of the network address and browser, with a key that changes every day (so nobody can be followed from one day to the next and the id cannot be turned back into an address), and keeps that id with the page, the referring site and the visitor's country and city. **The address itself is never stored** (it is sent once to IPinfo to find the place, see [external-services.md](external-services.md#ipinfo-visitor-locations)). A page is stored without its query string and without ids (`/notebooks/:id`), and robots, the admin area and browsers that send *Do Not Track* are not counted. Visits are deleted after `Analytics:RetentionDays` (400 days by default).

## Known gaps

These are real risks that are not handled yet:

- **Rate limiting is per instance and in memory.** Callers are limited by user id (or address when signed out), and new guest accounts are limited per address and in total ([configuration.md](configuration.md#rate-limiting)). With several API instances each keeps its own counters; share them (for example Redis) before scaling out. Behind a proxy, set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`, or every user shares one address.
- **JWTs cannot be revoked.** A stolen token works until it expires (up to 7 days). A deleted account's token stops working only because the account is gone.
- **Live updates are per instance.** SignalR has no backplane, so with several API instances a live line reaches only the clients connected to the instance that handled the event. Add a Redis backplane before scaling out.
- **Invite email can be abused** by a signed-in Google user to send up to 20 emails a request, repeatedly, to anyone. Add a daily cap per user.
- **The guest token is a bearer secret in `localStorage`**, readable by any script on the page, so an XSS bug would expose guests' accounts.
- **The audit log is a plain table, not tamper-proof.** It records integration changes, payment syncs, admin actions on users and changes to templates (`admin_audit_log`), but an admin with database access can edit it, and an admin who can give themselves roles can only be traced after the fact. Ship it to an append-only store if that matters.
- **The MediatR package reports a missing licence key** in the logs. It is allowed for development; a licensed version is required in production.
- **Dependencies** are not scanned automatically.

## Before going to production

1. Rotate every key that has appeared outside the secret store, and set a fresh `Jwt:Secret`.
2. Set `Frontend:Origin`, `Frontend:CallbackUrl` and the Google redirect URI to the real HTTPS addresses.
3. Serve both apps over HTTPS only; the session cookie is `Secure` in production.
4. Restrict the storage bucket's CORS rules to the frontend's origin.
5. Check the rate limits in [configuration.md](configuration.md#rate-limiting) suit your traffic, and set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` if a proxy sits in front of the API.
6. Make sure `ASPNETCORE_ENVIRONMENT=Production` (the OpenAPI document is only served in Development).
7. Back up the database and test a restore.
8. Run `dotnet list package --vulnerable` and `npm audit` and act on the results.
9. For payments: rotate the Stripe test key (it was shared in a chat), then activate the Stripe account, use live keys and a live price, and register the live webhook endpoint with its own `Stripe:WebhookSecret` ([external-services.md](external-services.md#going-live-later)).
