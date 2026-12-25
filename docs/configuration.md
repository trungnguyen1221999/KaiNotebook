# Configuration

Every number you might want to tune lives in **one file**: `backend/src/KaiNoteBook.Api/appsettings.json`. Change it, restart the API, done. The pages read plan numbers from the API, so the website text follows.

Secrets (API keys, the database password, the JWT secret) are **not** here; they go in user-secrets or environment variables ([setup.md](setup.md), [deployment.md](deployment.md)).

`appsettings.json` is plain JSON, so it cannot hold comments. This page is its manual.

Any setting can also be overridden by an environment variable with `__` between the names, for example `RateLimiting__Ai__Permits=40` or `Plans__Free__Notebooks=10`. That is how a deployment changes a number without editing the file.

- [Plans](#plans)
- [Scheduler](#scheduler)
- [Rate limiting](#rate-limiting)
- [Other settings](#other-settings)
- [Integrations (master key)](#integrations-master-key)
- [What stays in code](#what-stays-in-code)

---

## Plans

Section `Plans`. Code: `Application/Billing/PlanCatalog.cs`. The numbers are checked in the backend by `EntitlementService` and shown by the pages, which read them from `GET /api/plans` (and from `/api/users/me/entitlements`).

| Setting | Default | Meaning |
|---|---|---|
| `Plans:PaidPrice` | `29.99` | The Pro price per month, **for display only**. What Stripe charges is the Stripe Price (`Stripe:PriceId`), so keep the two equal. The admin's revenue does not use it: it uses the price and payments Stripe reports |
| `Plans:Currency` | `EUR` | The currency of `PaidPrice`, as a three-letter ISO 4217 code. The pages format the price with it (`€29.99`), and the admin's revenue is reported in it (payments in another currency are left out and counted) |
| `Plans:PastDueGraceDays` | `3` | After a payment fails, how many days Pro keeps working while Stripe retries the card, before the account goes back to Free |
| `Plans:Free:Notebooks` | `5` | Notebooks a Free user (and a guest) may own |
| `Plans:Free:AiUsesPerMonth` | `20` | AI uses per month (chat, Explain, a voice session) |
| `Plans:Free:TaskRunsPerMonth` | `10` | Scheduled task runs per month, on a schedule or with Run now. A run that fails is given back |
| `Plans:Paid:Notebooks` | `null` | `null` means unlimited |
| `Plans:Paid:AiUsesPerMonth` | `null` | `null` means unlimited |
| `Plans:Paid:TaskRunsPerMonth` | `250` | Scheduled task runs per month |

A limit of `null` is unlimited; any other value must be at least `1`, or the API refuses to start. Task runs and AI uses are separate allowances; both start over on the account's monthly anniversary. How many tasks an account may *have* is not a plan setting: see `Scheduler:MaxTasksPerUser`.

How the limits behave (month anchor, what counts) is in [business-logic.md](business-logic.md#2-plans-and-limits).

---

## Scheduler

Section `Scheduler`. Code: `Application/Scheduling/SchedulerOptions.cs`, used by `ScheduledTaskService` and `ScheduledTaskRunner`.

| Setting | Default | Meaning |
|---|---|---|
| `Scheduler:Enabled` | `true` | `false` stops the background worker (tasks are kept, nothing runs). Useful when you run a second API instance |
| `Scheduler:MinIntervalMinutes` | `15` | The shortest gap allowed between two runs of one task |
| `Scheduler:RunBudgetMinutes` | `5` | How long one run may take before it is stopped and marked failed |
| `Scheduler:TickSeconds` | `30` | How often the worker looks for due tasks |
| `Scheduler:MaxParallelRuns` | `3` | How many runs may go at once |
| `Scheduler:StaleAfterMinutes` | `15` | A run that is still running or queued after this long is marked failed. Must be longer than `RunBudgetMinutes` |
| `Scheduler:MaxTasksPerUser` | `50` | Most scheduled tasks one account may have, on any plan. It only keeps the database tidy; the plan limits how often tasks run (`Plans:*:TaskRunsPerMonth`) |

---

## Frontend addresses

Section `Frontend`. Code: `Infrastructure/Identity/FrontendOrigins.cs`.

| Setting | Default | Meaning |
|---|---|---|
| `Frontend:Origin` | (required) | The main address of the web app, no path, no trailing slash. It goes in emails and payment return links |
| `Frontend:CallbackUrl` | (required) | Where the Google sign-in sends the browser back to for the main origin (`<origin>/auth/callback`) |
| `Frontend:AllowedOrigins` | `["http://localhost:3000"]` | More addresses allowed to call the API from a browser (CORS). A Google sign-in returns to the origin it started from, if it is the main one or on this list. In an environment variable: `Frontend__AllowedOrigins__0`, `__1`... |

This is what lets one deployed API serve both the deployed site and a developer's local frontend. The API uses bearer tokens, not cookies, so allowing `http://localhost:3000` does not let another site act as a signed-in user. Remove it from `appsettings.json` (or override index 0) if you don't want it on a public API.

---

## Database

Section `Database`. Code: `Infrastructure/Persistence/DatabaseSetup.cs`.

| Setting | Default | Meaning |
|---|---|---|
| `Database:MigrateOnStart` | `false` | `true` applies pending migrations when the API starts. For a single-instance setup where nobody can run `dotnet ef` (the Docker and Railway setups). Otherwise apply them on purpose ([deployment.md](deployment.md#the-database)) |

The connection string (`ConnectionStrings:DefaultConnection`) may be a `postgresql://user:password@host:port/name?sslmode=require` URL or an Npgsql string.

---

## Demo

Section `Demo`. Code: `Application/Demo/DemoOptions.cs`. The admin demo is described in [admin-dashboard.md](admin-dashboard.md#the-admin-demo).

| Setting | Default | Meaning |
|---|---|---|
| `Demo:AdminEnabled` | `true` | Whether *Explore the admin demo* works. `false` hides the button and makes `POST /api/auth/demo` answer `404` |
| `Demo:SessionHours` | `24` | How long a demo account lives before it, its notebooks and its templates are deleted. Must be at least 1 while the demo is on |
| `Demo:MaxTemplates` | `10` | The most page templates one demo account may make |
| `Demo:CleanupMinutes` | `30` | How often the background service looks for demo accounts to delete |

---

## Rate limiting

Section `RateLimiting`. Code: `Api/RateLimiting/`. Each rule allows `Permits` calls in each window of `WindowSeconds` seconds, for one caller. A caller is the signed-in user, or the client address when signed out. A call over the limit gets `429 Too Many Requests` with a `Retry-After` header and a message.

| Rule | Default | Applies to |
|---|---|---|
| `RateLimiting:Enabled` | `true` | `false` switches all rate limiting off (for example in a load test) |
| `AnyRequest` | 600 per 60 s | Every API call, per caller |
| `Ai` | 20 per 60 s | AI chat, Explain, starting a voice session |
| `Create` | 30 per 60 s | Creating a notebook, uploading a cover or asset, creating a task |
| `Transcribe` | 60 per 60 s | Sending a voice recording for transcription |
| `Documents` | 30 per 60 s | Reading the text of an attached document |
| `RunTask` | 10 per 60 s | "Run now" on a task |
| `SignIn` | 30 per 60 s | Guest and Google sign-in |
| `Invite` | 10 per 3600 s | Inviting people to a notebook |
| `Track` | 120 per 60 s | The site's visitor tracker (`POST /api/track`: page views and a heartbeat every 30 s) |
| `GuestSignupPerClient` | 5 per 3600 s | New guest accounts one address may create |
| `GuestSignupInTotal` | 1000 per 3600 s | New guest accounts the whole server will create |

Each rule has the shape `{ "Permits": 20, "WindowSeconds": 60 }`; both must be above 0.

Things to know:

- **The counters are in memory, per API instance.** With two instances a caller gets twice the allowance, and a restart clears the counters. Good enough for one server; move the counters to a shared store (such as Redis) if you scale out.
- **Behind a proxy or load balancer** the address the API sees is the proxy's, so everyone would share one allowance. Set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` so the real client address is used ([deployment.md](deployment.md)).
- A returning guest who sends their token back is **not** counted as a new guest.

---

## Other settings

| Setting | Default | Meaning |
|---|---|---|
| `Jwt:ExpiryMinutes` | `10080` (7 days) | How long a sign-in lasts |
| `Admin:Emails` | two addresses | Google accounts that become admins (and get Pro). Replace with your own |
| `Gemini:BaseUrl` | `https://generativelanguage.googleapis.com/v1beta/openai/` | Gemini's OpenAI-compatible endpoint. Must be present; an admin can't clear it |
| `Gemini:Model` | `gemini-3.5-flash-lite` | The AI model. Must be present; an admin may override it from the Integrations page |
| `Analytics:RetentionDays` | `400` | How long visits (`visitor_sessions`, `page_views`) are kept before a daily clean-up deletes them. At least 30 |
| `FishAudio:Model` | `transcribe-2-pro` | The speech-to-text model. Must be present; an admin may override it |
| `SendGrid:FromName` | `Kai NoteBook` | The sender name on emails |

The keys and addresses (`ConnectionStrings:DefaultConnection`, `Jwt:Secret`, `Integrations:MasterKey`, `Gemini:ApiKey`, `FishAudio:ApiKey`, `SendGrid:ApiKey`, `SendGrid:FromEmail`, `Tavily:ApiKey`, `YouTube:ApiKey`, `Analytics:IpInfoToken`, `Stripe:SecretKey`, `Stripe:PriceId`, `Stripe:WebhookSecret`, Google sign-in and storage settings) are secrets or per-environment values; see [setup.md](setup.md) and [external-services.md](external-services.md).

The API **refuses to start** if `Gemini:BaseUrl`, `Gemini:Model` or `FishAudio:Model` is missing from the configuration: they are the defaults the admin site can override but never remove.

---

## Integrations (master key)

The keys and models of the outside services can also be changed from the admin dashboard ([admin-dashboard.md](admin-dashboard.md#integrations-keys-and-models)). A value saved there is stored in the database and **wins over the same setting in the configuration**; the configuration is what applies when nothing is saved. Keys saved there are **encrypted** with a master key that must stay outside the database.

| Setting | Meaning |
|---|---|
| `Integrations:MasterKey` | 32 random bytes written as base64 (a secret; user secrets or an environment variable, never a file in git). Without it, keys can't be saved from the admin site (models and sender names still can) and keys already saved can't be read |

Make one and store it (PowerShell; the same works with any tool that makes 32 random bytes):

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
dotnet user-secrets set "Integrations:MasterKey" ([Convert]::ToBase64String($bytes)) --project backend/src/KaiNoteBook.Api
```

- **A key of the wrong size or not base64 stops the API at start** with a message that names the setting.
- **Back it up** where only the operators can read it. If it is lost or replaced, the keys saved in the database can't be decrypted: the log says so, the configuration's values apply instead, and an admin saves the keys again.
- **Use a different key in each environment.** Never share the development key with production.
- Settings are read from the database when the API starts and then every 30 seconds, so with several instances a change made on one reaches the others within half a minute.

---

## What stays in code

Some numbers are deliberately **not** settings, because changing one alone would break something:

| Number | Why it is fixed |
|---|---|
| AI input bounds (message length, number of attached images and so on) | The browser enforces the same bounds; they would drift apart |
| Upload sizes and the image/file types allowed | Part of the upload contract with the browser and with storage |
| Document upload size (5 MB) and text kept (400,000 characters) | The chat box checks the same size; the AI's input bound matches the text |
| Voice recording size (2 MB) | Matches the length the recorder produces |
| Outside providers' addresses (`api.tavily.com`, `api.fish.audio`, `www.googleapis.com`...) and their timeouts | They belong to each service's adapter and its protocol; a different provider needs different code, not a different setting |
| Invite counts per notebook (20 people, 500 links) | Security bounds, not product choices |
| Text lengths (title 80, instructions 4,000...) | Shared with the forms and the database |

If you need to change one, change it in the code and the matching place on the frontend together ([security.md](security.md#input-and-abuse-limits)).
