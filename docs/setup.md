# Setup

How to run Kai NoteBook on your computer, and what to change to deploy it. For what each service does and where to get its key, see [external-services.md](external-services.md).

The repository has two apps that run together:

| App | Folder | Runs at (local) |
| --- | --- | --- |
| .NET 10 backend (API, AI, scheduler, database) | `backend/` | `https://localhost:7238` |
| Next.js 16 frontend (the UI) | `frontend/` | `http://localhost:3000` |

## 1. What you need

| Need | Why |
| --- | --- |
| [.NET 10 SDK](https://dotnet.microsoft.com/download) | Builds and runs the backend |
| `dotnet-ef` (`dotnet tool install --global dotnet-ef`) | Applies database migrations |
| Node.js 20.9 or newer, and npm | Builds and runs the frontend |
| A PostgreSQL database | Stores everything. Hosted or local |
| A Google OAuth client | Sign-in. See [Google sign-in](external-services.md#google-sign-in) |

Everything else is optional; without it only the matching feature is off (see the table in [external-services.md](external-services.md#overview)): a [Gemini key](https://aistudio.google.com/apikey) for AI, Tavily and YouTube keys for search, a Fish Audio key for voice notes, SendGrid for email and an S3-compatible bucket for files.

## 2. Get the code

```bash
git clone https://github.com/trungnguyen1221999/KaiNotebook.git
cd KaiNotebook
```

All commands below are run from this folder (the repository root) unless a step says otherwise.

## 3. Configure the backend

Settings that are not secret are already in `backend/src/KaiNoteBook.Api/appsettings.json` (plan limits, task timing, rate limits, model names, the list of admin emails; every one is explained in [configuration.md](configuration.md)) and `appsettings.Development.json` (the frontend's local addresses). **Secrets go in user secrets**, never in those files. First create an empty PostgreSQL database (for example `kainotebook`); the next step creates the tables inside it.

```bash
# Required
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=kainotebook;Username=postgres;Password=<password>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Authentication:Google:ClientId" "<client id>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Authentication:Google:ClientSecret" "<client secret>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Jwt:Secret" "<a random string of at least 32 characters>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Jwt:Issuer" "KaiNoteBook.Api" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Jwt:Audience" "KaiNoteBook.Client" --project backend/src/KaiNoteBook.Api

# Optional features (each one switches on one feature)
dotnet user-secrets set "Gemini:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Tavily:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "YouTube:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Analytics:IpInfoToken" "<token from ipinfo.io>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "FishAudio:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "SendGrid:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "SendGrid:FromEmail" "<a sender verified in SendGrid>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "S3:Endpoint" "<address>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "S3:Region" "<region>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "S3:Bucket" "<bucket>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "S3:AccessKeyId" "<key id>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "S3:SecretAccessKey" "<secret>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Stripe:SecretKey" "<sk_test_... from Stripe's test mode>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Stripe:PriceId" "<price_... of the Pro price>" --project backend/src/KaiNoteBook.Api
dotnet user-secrets set "Stripe:WebhookSecret" "<whsec_... printed by stripe listen>" --project backend/src/KaiNoteBook.Api

# Only to save keys from the admin dashboard (32 random bytes as base64; see configuration.md)
dotnet user-secrets set "Integrations:MasterKey" "<32 random bytes as base64>" --project backend/src/KaiNoteBook.Api
```

The keys above can also be entered later in the admin dashboard (**Integrations**), without a restart. That needs `Integrations:MasterKey`, which encrypts what is saved in the database; how to make one is in [configuration.md](configuration.md#integrations-master-key). Keys in user secrets keep working, and a key saved in the dashboard wins over the same key here.

Stripe takes a few more steps in the Stripe dashboard (a product with a tax code, the customer portal, the CLI for webhooks); they are in [external-services.md](external-services.md#setting-up-the-sandbox-test-mode-no-real-money). It costs nothing and moves no real money in test mode.

For a hosted database use the connection string your provider gives you, adding `SSL Mode=Require` when it asks for it. If the password has special characters, quote the whole string.

In Google Cloud, add `https://localhost:7238/signin-google` as an authorized redirect URI of your OAuth client.

To make yourself an admin (Pro for free, no limits), replace the addresses in `Admin:Emails` in `backend/src/KaiNoteBook.Api/appsettings.json` with your Google email; it is applied the next time you sign in. **To try paying for Pro, sign in with a Google account that is not an admin**, because admins already have Pro.

## 4. Create the database tables

```bash
dotnet ef database update --project backend/src/KaiNoteBook.Infrastructure --startup-project backend/src/KaiNoteBook.Api
```

It creates every table in the database from step 3. Run it again after pulling changes that add a migration. To add a migration after changing an entity:

```bash
dotnet build backend/src/KaiNoteBook.Api
dotnet ef migrations add <Name> --project backend/src/KaiNoteBook.Infrastructure --startup-project backend/src/KaiNoteBook.Api --no-build
dotnet build backend/src/KaiNoteBook.Api
dotnet ef database update --project backend/src/KaiNoteBook.Infrastructure --startup-project backend/src/KaiNoteBook.Api --no-build
```

Build before and after adding a migration: `--no-build` reads the compiled assembly, so a stale build hides the change. A running API locks its files, so stop it before building.

## 5. Run the backend

```bash
dotnet dev-certs https --trust
dotnet run --launch-profile https --project backend/src/KaiNoteBook.Api
```

The API listens on `https://localhost:7238` (and `http://localhost:5136`). Without any optional keys it still starts; the matching features report that they are not configured.

## 6. Configure and run the frontend

The backend's development certificate is self-signed. Your browser trusts it after `dotnet dev-certs https --trust`, but Node (which the frontend's server code uses to call the backend) does not. Export it once per machine:

```bash
dotnet dev-certs https --export-path frontend/certs/localhost-dev.pem --format Pem
```

Then:

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev
```

(On Windows PowerShell use `Copy-Item .env.example .env`.) `npm run dev` already points Node at the exported certificate. Without it, server actions fail with `TypeError: fetch failed` even though the backend is up. Restart `npm run dev` after exporting.

The frontend's `.env` needs one variable:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | The backend's URL, `https://localhost:7238` locally |

Open <http://localhost:3000>.

## 7. Check that it works

1. Sign in with Google (and try "Continue as guest" in a private window).
2. Create a notebook and add some text.
3. Upload an image (needs storage).
4. Send a message to the AI agent (needs a Gemini key and a Google account).
5. Create a scheduled task and press **Run now** (needs AI; allow about 30 seconds for it to start).

## 8. Everyday commands

| Where | Command | What it does |
| --- | --- | --- |
| `backend/` | `dotnet test` | Runs the unit tests |
| `backend/` | `dotnet build` | Builds everything |
| `frontend/` | `npm run dev` | Starts the dev server |
| `frontend/` | `npm run lint` | Checks code style |
| `frontend/` | `npm run typecheck` | Checks TypeScript types |
| `frontend/` | `npm run build` | Builds for production |
| `frontend/` | `npm run build:drawing` | Rebuilds the drawing engine script the backend embeds; see [drawing-engine.md](drawing-engine.md) |

## 9. Deploying

To run everything in containers with one command, copy `docker-compose.env.example` to `docker.env`, fill it in and run `docker compose --env-file docker.env up --build` ([deployment.md](deployment.md#docker-and-docker-compose)).

For a real server see [deployment.md](deployment.md): Railway and Netlify step by step, the production settings, building and running each app, migrations, running behind a proxy, and a release checklist.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `TypeError: fetch failed` on the frontend | Export the dev certificate (step 6), make sure the backend is running, restart `npm run dev` |
| The API stops at start with `Missing configuration: ...` | Set that key in user secrets (step 3) |
| `relation "..." does not exist` | Apply the migrations (step 4) |
| "AI is not configured" | Set `Gemini:ApiKey`, then restart the backend |
| "Sign in with Google to use AI" | Guests cannot use AI, tasks or voice notes. Sign in with Google |
| "You've used all your AI uses" | Free has 20 per month, restarting on the account's monthly anniversary. Use an admin account to lift the limit while developing |
| Google sign-in says `redirect_uri_mismatch` | Add `https://<backend-host>/signin-google` in Google Cloud |
| Upload fails with a CORS error | Add the frontend's address to the bucket's CORS rules |
| The API will not build: file is locked | Stop the running API first (`Get-Process KaiNoteBook.Api`) |
| `dotnet ef migrations add` finds no changes | Build first (`--no-build` uses the compiled assembly) |
| `dotnet test` says "No test is available in ...Domain.UnitTests.dll" | Expected: that project has no tests yet. The Application tests run and pass |
| A scheduled task never starts | The backend must be running; check `Scheduler:Enabled` is not `false` |
| Invite or task emails do not arrive | Without a SendGrid key the backend only logs them. With one, check `SendGrid:FromEmail` is verified, and the spam folder |
| Changed `.env` and nothing happened | Restart `npm run dev` |
| A PDF has no readable text | Scanned PDFs without a text layer are not supported |
