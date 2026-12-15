# External services

Everything the backend talks to outside its own process. Each service sits behind an interface in the backend, so the rest of the code never knows which provider is used and tests use fakes.

All keys live in the **backend** (`backend/src/KaiNoteBook.Api`), never in the frontend. See [Handling secrets](#handling-secrets).

- [Overview](#overview)
- [PostgreSQL](#postgresql)
- [Google sign-in](#google-sign-in)
- [Gemini (AI)](#gemini-ai)
- [Tavily (web search)](#tavily-web-search)
- [YouTube Data API (video search)](#youtube-data-api-video-search)
- [Fish Audio (speech to text)](#fish-audio-speech-to-text)
- [SendGrid (email)](#sendgrid-email)
- [S3-compatible storage (files)](#s3-compatible-storage-files)
- [Stripe (payments)](#stripe-payments)
- [IPinfo (visitor locations)](#ipinfo-visitor-locations)
- [Handling secrets](#handling-secrets)
- [Adding a new service](#adding-a-new-service)

## Overview

| Service | Used for | Interface (`Application/Common/Interfaces`) | Needed to start? | If it is not configured |
| --- | --- | --- | --- | --- |
| PostgreSQL | all data | `IRepository<T>`, `IUnitOfWork` | **Yes** | the API cannot work |
| Google OAuth | sign-in with Google | (ASP.NET authentication) | **Yes** | the API refuses to start |
| JWT secret | signing the session token | `IJwtTokenGenerator` | **Yes** | the API refuses to start |
| Gemini | chat, Explain, scheduled tasks | `IAiClient` | No | AI features answer "AI is not configured." (`503`) |
| Tavily | web search for the AI | `IWebSearchService` | No | the AI is not offered web search |
| YouTube Data API | video search for the AI | `IVideoSearchService` | No | the AI is not offered video search |
| Fish Audio | voice notes | `ISpeechToTextService` | No | starting a voice note reports it is not configured (`503`) |
| SendGrid | invite and task emails | `IEmailSender` | No | emails are only written to the log |
| S3 storage | covers, images, files | `IFileStorage` | No | anything that needs storage fails with a clear error |
| Stripe | Pro subscriptions | `IPaymentGateway` | No | the upgrade buttons say "coming soon"; Pro can't be bought |
| IPinfo | the country and city of a visit, for the admin's Live View | `IGeoLocator` | No | visits are counted without a place |

"Not configured" services are replaced by a `NotConfigured...` or `NoOp...` implementation (in `Infrastructure/ExternalServices`), so a developer can run the API with only a database and Google credentials.

Every service except S3 is built from the **current settings** (the admin's saved values over the configuration), and built again when an admin changes one in the dashboard, so keys and models can be changed with no restart ([admin-dashboard.md](admin-dashboard.md#integrations-keys-and-models)). The keys listed in each section below are the configuration keys; the same ones are what the Integrations page edits.

Every outgoing HTTP call has a timeout, and a failure is turned into a short message the user can read; raw provider errors never reach the browser.

## PostgreSQL

- **Used by:** everything. EF Core with Npgsql, in `Infrastructure/Persistence`. Migrations are in `Persistence/Migrations`.
- **Settings:**

  | Key | Value |
  | --- | --- |
  | `ConnectionStrings:DefaultConnection` | The connection the API and the EF migrations use (a pooled one is fine) |

  (`ConnectionStrings:MigrationsConnection` is named in `AppSettings.cs` but nothing reads it yet; migrations use `DefaultConnection`.)

- **Notes:**
  - Create the empty database first; `dotnet ef database update` creates the tables inside it (see [setup.md](setup.md#4-create-the-database-tables)).
  - Times are stored as `timestamptz` and **must be UTC**: Npgsql rejects a non-UTC `DateTimeOffset`. Code that builds a time from a user's time zone (for example the schedule's next-run time) converts it with `ToUniversalTime()` first.
  - The AI-use counter and the scheduler's "claim a due task" step use single SQL statements (an upsert and an update) so they are safe when several requests or backend instances run at once.
  - A remote database can time out now and then; the API logs it and the next request works. Scheduler ticks that fail are logged and retried at the next tick.

## Google sign-in

- **Used by:** `AuthController` (`GET /api/auth/google/login`, `GET /api/auth/google/callback`).
- **Settings (secret):**

  | Key | Value |
  | --- | --- |
  | `Authentication:Google:ClientId` | OAuth client id |
  | `Authentication:Google:ClientSecret` | OAuth client secret |
  | `Jwt:Secret` | Long random signing key for the session token (HMAC-SHA256) |
  | `Jwt:Issuer`, `Jwt:Audience` | Any consistent strings, for example `KaiNoteBook.Api` and `KaiNoteBook.Client` |
  | `Jwt:ExpiryMinutes` | Optional. Defaults to 10080 (7 days) |
  | `Frontend:CallbackUrl` | Where the backend sends the browser after sign-in, for example `http://localhost:3000/auth/callback` |
  | `Frontend:Origin` | The frontend's origin (scheme, host, port, no path). Allowed through CORS and used in email links |

- **Setup:** in the [Google Cloud console](https://console.cloud.google.com/apis/credentials) create an OAuth client of type *Web application*. Add the **authorized redirect URI** `https://<backend-host>/signin-google` (for local development, `https://localhost:7238/signin-google`).
- **Notes:** the handshake uses a short-lived cookie (`KaiNoteBook.External`, 10 minutes) that is deleted once the app's own JWT is issued. The JWT carries the user id, role, account type (`Google` or `Guest`), email, name and picture.

## Gemini (AI)

- **Used by:** the notebook chat, Explain and scheduled tasks. Code: `Infrastructure/ExternalServices/Ai/GeminiAiClient.cs`.
- **How:** Google's OpenAI-compatible endpoint (`https://generativelanguage.googleapis.com/v1beta/openai/`) with a bearer key. Chat replies are streamed; Explain is a single completion. Tool calls use the OpenAI function-calling format.
- **Settings:**

  | Key | Value |
  | --- | --- |
  | `Gemini:ApiKey` | API key from [Google AI Studio](https://aistudio.google.com/apikey) (secret) |
  | `Gemini:Model` | The one model used by every AI feature. Default `gemini-3.5-flash-lite` |
  | `Gemini:BaseUrl` | Optional. Another Gemini-compatible address |

- **Limits:** each request times out after **120 seconds**. A busy provider is reported to the user as "busy" (`429`); any other failure as "unavailable" (`502`).
- **Notes:**
  - Using Gemini's built-in Google Search grounding needs a billed account (the free tier answers `429`), which is why web search is a separate tool (Tavily).
  - Everything sent to the model is bounded first (turn count, text length, image count and type, document size); see [business-logic.md](business-logic.md#6-the-ai-assistant).

## Tavily (web search)

- **Used by:** the `web_search` tool. Code: `ExternalServices/Search/TavilyWebSearchService.cs`.
- **Settings:** `Tavily:ApiKey` from [app.tavily.com](https://app.tavily.com) (secret; a free tier exists).
- **How:** `POST https://api.tavily.com/search` with a basic-depth search, **5 results**, timeout 30 seconds. The query is cut to 300 characters and each snippet to 500 before going back to the model.
- **Errors:** a rejected key, a busy service and a used-up quota (Tavily answers `432`/`433`) are each reported to the model as a short message, so the AI can tell the user instead of failing silently.

## YouTube Data API (video search)

- **Used by:** the `youtube_search` tool. Code: `ExternalServices/Search/YouTubeVideoSearchService.cs`.
- **Settings:** `YouTube:ApiKey` (secret). Create the key in the [Google Cloud console](https://console.cloud.google.com/apis/library/youtube.googleapis.com) with **YouTube Data API v3 enabled**. A Gemini key from AI Studio does **not** work for this.
- **How:** `GET https://www.googleapis.com/youtube/v3/search` for videos, `safeSearch=moderate`, **5 results**, timeout 30 seconds. Each result has the title, channel, a snippet and the video link.
- **Quota:** the default daily quota is 10,000 units and one search costs 100, so roughly **100 searches a day** across all users. When it is used up the error is reported to the model.

## Fish Audio (speech to text)

- **Used by:** voice notes. Code: `ExternalServices/Speech/FishAudioSpeechToTextService.cs`.
- **Settings:**

  | Key | Value |
  | --- | --- |
  | `FishAudio:ApiKey` | API key from [fish.audio](https://fish.audio) (secret) |
  | `FishAudio:Model` | Optional. Defaults to `transcribe-2-pro` |

- **How:** each spoken phrase is sent as a WAV file to `POST https://api.fish.audio/v1/asr` (multipart, with an optional language). Timeout **45 seconds**. The browser only sends phrases where it heard speech, so silence is not billed.
- **Cost:** the API needs **API credit**, which is separate from a subscription's credit, and is billed per second of audio. Without credit the service answers with an error and the user is told voice notes are unavailable. Check Fish Audio's pricing page for current rates.
- **Notes:** a clip is accepted when it is between 64 bytes and 2 MB. See [business-logic.md](business-logic.md#7-voice-notes).

## SendGrid (email)

- **Used by:** the notebook invite email and the scheduled-task result email. Code: `ExternalServices/Emailing` (`SendGridEmailSender`, `NotebookInviteEmailTemplate`, `TaskRunEmailTemplate`).
- **Settings:**

  | Key | Value |
  | --- | --- |
  | `SendGrid:ApiKey` | API key with *Mail Send* permission (secret) |
  | `SendGrid:FromEmail` | A sender address **verified in SendGrid** (single sender or a verified domain) |
  | `SendGrid:FromName` | Optional display name. Default `Kai NoteBook` |

  `FromEmail` is required whenever an API key is set, or the API refuses to start.
- **How:** SendGrid's v3 mail-send API. The HTML emails are built in code, and links point at `Frontend:Origin`. A successful send is answered with `202`.
- **If the key is missing:** `NoOpEmailSender` writes what it would have sent to the log. Sharing and tasks work the same; people just receive nothing.
- **Notes:** sending is best effort. A failure is logged and never undoes an invite or a task run. A sender address that is not verified is rejected by SendGrid (`403`), so verify it first.

## S3-compatible storage (files)

- **Used by:** covers, images and files on pages. Code: `ExternalServices/Storage/S3FileStorage.cs`. Any S3-compatible provider works.
- **Settings (all required for storage to work):**

  | Key | Value |
  | --- | --- |
  | `S3:Endpoint` | Storage address |
  | `S3:Region` | Region |
  | `S3:Bucket` | Bucket name |
  | `S3:AccessKeyId` | Access key |
  | `S3:SecretAccessKey` | Secret key (secret) |

- **How:** the backend never touches file bytes. It checks permissions, then hands out **signed URLs**: uploads are valid for 10 minutes (the browser must send the same content type), downloads for 1 hour. It also deletes files by key or prefix when a notebook or account is deleted.
- **CORS:** the bucket must allow `PUT` and `GET` from the frontend's origin, otherwise browser uploads fail with a CORS error.
- **If not configured:** the API still starts; operations that need storage fail with a clear message.
- Key layout and size limits: [business-logic.md](business-logic.md#5-files-and-uploads).

## Stripe (payments)

Code: `Infrastructure/ExternalServices/Payments/StripePaymentGateway.cs` (the `IPaymentGateway` implementation, over the Stripe.net library), `Application/Commands/Billing` (the rules), `Api/Controllers/BillingController.cs`.

The backend owns all of it. The browser only goes where the backend sends it.

| Step | What happens |
| --- | --- |
| Pay | `POST /api/billing/checkout` makes the user a Stripe **customer** (once) and a hosted **Checkout** session for the Pro price. The browser goes to Stripe's page and pays there. Card details never touch this app |
| Come back | Stripe returns to Settings → Billing with `?checkout=success&checkout_id=cs_...`. The page calls `POST /api/billing/confirm`, which reads that checkout from Stripe and records the subscription, so Pro is on at once |
| Afterwards | Stripe sends **webhooks** to `POST /api/billing/webhook` (renewals, cancellations, failed payments, refunds). The backend verifies the signature, updates the subscription and its price, and writes each invoice and refund to the **payment ledger** that the admin's revenue is worked out from ([admin-dashboard.md](admin-dashboard.md#revenue-from-the-payment-ledger)) |
| Manage | `POST /api/billing/portal` opens Stripe's **customer portal**: change card, see invoices, cancel at the end of the period |
| Delete account | The subscription is cancelled at Stripe first; if that fails the account is not deleted |

The app treats a user as Pro while the subscription is `active` (or `trialing`), and for a few days (`Plans:PastDueGraceDays`) after a payment failed while Stripe retries. After that they are back on Free. Nothing is deleted. Rules: [business-logic.md](business-logic.md#2-plans-and-limits).

### Settings

| Key | Kind | Meaning |
| --- | --- | --- |
| `Stripe:SecretKey` | secret | `sk_test_...` (sandbox) or `sk_live_...`. Without it payments are off |
| `Stripe:PriceId` | per environment | The id of the recurring Price for Pro (`price_...`). Without it payments are off |
| `Stripe:WebhookSecret` | secret | `whsec_...`, the signing secret of the webhook endpoint. Without it webhooks are refused |

Set them in user-secrets (development) or `Stripe__SecretKey`, `Stripe__PriceId`, `Stripe__WebhookSecret` (production). There is no publishable key because the app uses Stripe's hosted Checkout page, not Stripe.js. The price shown on the pages (`Plans:PaidPrice`, `Plans:Currency`) is only for display: **what is charged is the Stripe Price**, so keep them equal. The admin's revenue does not use `Plans:PaidPrice`; it uses the price and payments Stripe reports (only `Plans:Currency` picks which currency the report is in).

### Setting up the sandbox (test mode, no real money)

1. Sign up at stripe.com (free) and switch the dashboard to **Test mode** / a sandbox.
2. **Developers → API keys:** copy the secret key (`sk_test_...`) into `Stripe:SecretKey`.
3. **Product catalog → Add product:** "Kai NoteBook Pro", recurring, monthly, price **29.99 EUR**. Copy the Price id into `Stripe:PriceId`.
4. **Give the product a tax code.** Stripe's *Managed Payments* is on by default and refuses checkout for a product without one. Use `txcd_10103000` (software as a service, personal use) on the product.
5. **Settings → Billing → Customer portal:** save the default configuration once (allow cancelling at the end of the period, updating the card, invoice history), or Manage billing fails with "no configuration".
6. **Webhooks on your computer:** install the Stripe CLI and run  
   `stripe listen --forward-to https://localhost:7238/api/billing/webhook --skip-verify`  
   It prints a `whsec_...` secret: put it in `Stripe:WebhookSecret` and restart the API. (Buying Pro works without the CLI because of the confirm step, which also records the first payment; renewals, cancellations, failed payments and refunds need it.)
7. **Webhooks from the dashboard (a deployed backend):** add an endpoint `https://<backend-host>/api/billing/webhook` with the events `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed` and `charge.refunded`, and put its signing secret in `Stripe:WebhookSecret`. Without the last three the subscriptions still work but the revenue pages have no payments.

### Trying it

Sign in with a Google account that is **not** in `Admin:Emails` (admins already have Pro), open Pricing and press *Get Pro*. On Stripe's page use the test card **4242 4242 4242 4242**, any future expiry, any CVC. More test cards (declined, needs 3-D Secure) are in Stripe's docs under *Testing*. To see a failed renewal, use *Test clocks* in the dashboard, or cancel from the portal to see "ends on".

### Going live later

Stripe supports Finland. Activate the account, create the product and price again in live mode, set the `sk_live_` key, the live price id and a live webhook endpoint (`https://<backend-host>/api/billing/webhook`, events `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`), and the same code runs. Check tax settings first.

- **If not configured:** the API still starts; `GET /api/plans` says `paymentsEnabled: false` and the upgrade buttons say "coming soon".

## IPinfo (visitor locations)

- **Used by:** the visitor tracking behind the admin's Live View and traffic reports (see [business-logic.md](business-logic.md#admin-area)). Code: `ExternalServices/Geo/IpInfoGeoLocator.cs`.
- **Settings:** `Analytics:IpInfoToken` from [ipinfo.io](https://ipinfo.io) (secret). Without it visits are still counted, just without a country or city, and the map stays empty.
- **How:** when a visit starts, the visitor's network address is sent to `GET https://ipinfo.io/{ip}/json` (the token goes in an `Authorization: Bearer` header, not the address) and the answer's country, city and coordinates are kept. **Only the place is stored, never the address.** One lookup per visit, not per page; answers are remembered in memory for 24 hours (10 minutes when the address is unknown); private and loopback addresses are never sent. Timeout 3 seconds, and a failure is logged without the address and the visit is counted without a place.
- **Plans:** this endpoint gives city-level data on a token that has it (the free plan's quota is small, around 50,000 requests a month on older tokens). If the quota is used up or the token is refused, the code falls back to the **Lite** service (`https://api.ipinfo.io/lite/{ip}`), which is free and unlimited but knows only the country, so the map then shows country-level data. The newer *Core* endpoint (`api.ipinfo.io/lookup`) is not used. Check IPinfo's pricing page for current plans.
- **Privacy:** sending an address to IPinfo is a transfer to a third party. Say so in the privacy policy ([roadmap.md](roadmap.md)).
- **Locally:** a development visit comes from `localhost`, which is private, so no place is found. To try it, run the API with `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` and send `X-Forwarded-For: 1.1.1.1` with your test request.

## Handling secrets

- **Development:** `dotnet user-secrets` on the API project. The user-secrets id is in `KaiNoteBook.Api.csproj`. Example:

  ```bash
  dotnet user-secrets set "Gemini:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api
  dotnet user-secrets list --project backend/src/KaiNoteBook.Api
  ```

- **Production:** environment variables, with `__` instead of `:` (for example `Gemini__ApiKey`, `S3__SecretAccessKey`).
- **From the admin dashboard:** an admin can change the keys and models of the services listed in the Integrations page without a restart. They are saved in the database, encrypted with `Integrations:MasterKey`, and win over the configuration; "Use configuration" goes back to it ([admin-dashboard.md](admin-dashboard.md#integrations-keys-and-models)). The S3 keys, the database connection, `Jwt:Secret` and Google sign-in are not editable there.
- **In git:** `appsettings.json` holds only placeholders and non-secret defaults (model names, the Gemini base address, the admin email list, empty key fields). **Never commit a key.** If a key is pasted into a chat, an issue or a commit, rotate it.
- The frontend's `.env` holds no service keys; it only has the app's and the backend's public URLs.

## Adding a new service

1. Define an interface in `backend/src/KaiNoteBook.Application/Common/Interfaces`, with an `IsConfigured` flag if the service is optional.
2. Implement it in `Infrastructure/ExternalServices/<Area>` and add a `NotConfigured...` (or `NoOp...`) implementation for when its key is missing.
3. Add the setting names to `Infrastructure/AppSettings.cs`, and give the service a factory in `Infrastructure/Settings/ExternalServiceFactories.cs` that builds it from `IServiceSettings` (not straight from `IConfiguration`), registered in `InfrastructureServiceCollectionExtensions.cs` with `AddReloadable`. That is what lets an admin change its key without a restart.
4. Put placeholders in `appsettings.json` and the real values in user secrets. Defaults the service always needs (a model name, a base address) go in `appsettings.json` too, not in code.
5. To make its key editable from the admin dashboard, add it to `Application/Integrations/IntegrationCatalog.cs` (and a request for it in `Infrastructure/Settings/ServiceProbe.cs` for the "Test connection" button). A test checks the catalog's keys match `AppSettings`.
6. Make a fake in `backend/tests/KaiNoteBook.Application.UnitTests/TestDoubles` and test the code that uses it.
7. Add the service to the table at the top of this page.
