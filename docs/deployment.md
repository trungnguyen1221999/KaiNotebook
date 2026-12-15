# Deployment

How to put the app on a server. The repository has **no Dockerfile and no CI pipeline yet**; this page says what has to be done and shows what to add. For configuration keys see [setup.md](setup.md) and [external-services.md](external-services.md).

- [What gets deployed](#what-gets-deployed)
- [Settings for production](#settings-for-production)
- [Building and running the backend](#building-and-running-the-backend)
- [Building and running the frontend](#building-and-running-the-frontend)
- [The database](#the-database)
- [Things that matter behind a proxy](#things-that-matter-behind-a-proxy)
- [Scaling and the scheduler](#scaling-and-the-scheduler)
- [Monitoring and backups](#monitoring-and-backups)
- [Release checklist](#release-checklist)
- [Suggested pipeline](#suggested-pipeline)

## What gets deployed

| Part | Runtime | Needs |
| --- | --- | --- |
| Backend (`backend/src/KaiNoteBook.Api`) | .NET 10 | PostgreSQL; the providers' keys; a public HTTPS address |
| Frontend (`frontend/`) | Node.js 20.9 or newer | The backend's public address; a public HTTPS address |
| Storage bucket | S3-compatible | CORS allowing the frontend's origin |

They are deployed separately and can be on different hosts. The frontend's Vercel-style serverless hosting works; the backend needs a host that keeps a process running, because the scheduler is a background service.

## Settings for production

**Backend**, as environment variables (`__` stands for `:`):

| Variable | Value |
| --- | --- |
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `ConnectionStrings__DefaultConnection` | The production database |
| `Authentication__Google__ClientId`, `Authentication__Google__ClientSecret` | The OAuth client, with `https://<backend-host>/signin-google` as a redirect URI |
| `Jwt__Secret`, `Jwt__Issuer`, `Jwt__Audience` | A fresh random secret of at least 32 characters, the same on every instance |
| `Integrations__MasterKey` | 32 random bytes as base64, **different from development and backed up**, the same on every instance. It encrypts the keys admins save in the dashboard; lose it and those saved keys can't be read ([configuration.md](configuration.md#integrations-master-key)) |
| `Frontend__Origin` | The frontend's origin, for example `https://app.example.com` (CORS and email links) |
| `Frontend__CallbackUrl` | `https://app.example.com/auth/callback` |
| `Admin__Emails__0`, `Admin__Emails__1`... | Admin Google emails (replaces the list in `appsettings.json`) |
| `Gemini__ApiKey`, `Tavily__ApiKey`, `YouTube__ApiKey`, `FishAudio__ApiKey`, `Analytics__IpInfoToken` | Provider keys (each switches one feature on) |
| `SendGrid__ApiKey`, `SendGrid__FromEmail`, `SendGrid__FromName` | Email |
| `Stripe__SecretKey`, `Stripe__PriceId`, `Stripe__WebhookSecret` | Payments (live keys in production). The webhook endpoint to register at Stripe is `https://<backend-host>/api/billing/webhook` |
| `S3__Endpoint`, `S3__Region`, `S3__Bucket`, `S3__AccessKeyId`, `S3__SecretAccessKey` | Storage |
| `Scheduler__Enabled` | `true` on the instance that runs tasks; `false` elsewhere |
| Any other tunable number, for example `Plans__Free__Notebooks` or `RateLimiting__Ai__Permits` | See [configuration.md](configuration.md) for the full list and defaults |

`appsettings.Production.json` only lowers the log level, and `appsettings.Development.json` (which carries the localhost `Frontend` addresses) is not used in production, so the `Frontend__*` values **must** be set or the API will not start.

**Frontend:**

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | The backend's public HTTPS address (read at build time for the browser) |

## Building and running the backend

```bash
dotnet publish backend/src/KaiNoteBook.Api -c Release -o publish
cd publish
dotnet KaiNoteBook.Api.dll
```

By default it listens on the addresses in `ASPNETCORE_URLS`. Run it as a service that restarts on failure (a systemd unit, a container, or your platform's process manager).

An example container build, which you would add as `backend/Dockerfile` (not in the repository yet):

```dockerfile
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/ backend/
RUN dotnet publish backend/src/KaiNoteBook.Api -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "KaiNoteBook.Api.dll"]
```

The drawing engine is a script embedded in the Application assembly, so nothing extra is copied. If you change the TypeScript in `backend/drawing-engine`, rebuild the script (`npm run build:drawing`) **before** publishing and commit it.

## Building and running the frontend

```bash
cd frontend
npm ci
npm run build
npm start
```

Set `NEXT_PUBLIC_API_URL` when you build, since it is compiled into the browser bundle. The AI and voice route handlers can run for up to 300 seconds, so a platform with a short function time limit must allow that (or the chat will be cut off).

## The database

- Create the empty database and a user with rights to create tables.
- Apply the migrations **before** starting the new backend version: `dotnet ef database update --project backend/src/KaiNoteBook.Infrastructure --startup-project backend/src/KaiNoteBook.Api` with the production connection string, or generate a script with `dotnet ef migrations script --idempotent` and run it with your usual tooling.
- Nothing applies migrations on startup.
- Adding a column with a default is safe to do before the code that uses it. Anything else needs a plan for the moment between the migration and the deploy.

## Things that matter behind a proxy

- **TLS termination and client addresses.** The API calls `UseHttpsRedirection`. Behind a proxy that terminates TLS, set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` so the app sees the original scheme and does not redirect forever. The same setting makes the API see the real client address, which the rate limits use for signed-out callers and for new guest accounts, and which visitor tracking turns into a country and city; without it everyone shares the proxy's address (so every visit would look like it came from the proxy, and the map would show one place).
- **Rate limit counters** are kept in memory per instance ([configuration.md](configuration.md#rate-limiting)).
- **Streaming.** The AI chat is a long-lived streamed response. Do not let the proxy buffer it (the response already sends `X-Accel-Buffering: no`) and give it a read timeout above 120 seconds; a model call alone can take that long.
- **WebSockets.** The live pages connect **from the browser straight to the API** (`NEXT_PUBLIC_API_URL`, `wss://…/hubs/live` and `/hubs/me`), so the proxy must pass WebSocket upgrades and not close idle connections too soon (SignalR pings every 15 seconds). Without them the admin's Live View falls back to refreshing every 10 seconds and users simply get no toasts. With more than one API instance add a Redis backplane first ([roadmap.md](roadmap.md#not-built-yet)).
- **Request size.** The chat accepts up to 16 MB, Explain up to 12 MB and a voice phrase 2 MB. Raise the proxy's body limit to at least 16 MB for the chat route.
- **CORS** allows exactly one origin (`Frontend:Origin`), so a second frontend address (a preview URL, a `www` variant) is blocked until added.
- **Cookies.** The session cookie is `Secure` in production, so the frontend must be served over HTTPS.

## Scaling and the scheduler

- The API itself is stateless (the session is a JWT and everything is in the database), so you can run several instances behind a load balancer. They must share the same `Jwt:Secret`.
- **Scheduled tasks:** an instance with `Scheduler:Enabled=true` wakes every 30 seconds (`Scheduler:TickSeconds`) and claims due tasks with one atomic update, so two scheduler instances never start the same run, and each instance runs at most 3 runs at a time (`Scheduler:MaxParallelRuns`). Simplest setup: one instance with the scheduler on, others off.
- **The backend must be running when a task is due.** A task whose time passes while the backend is down runs when it comes back (it is overdue), once.
- Each drawing is built by running a script in Jint, 0.2 to 0.7 seconds of CPU; a busy chat server should have a core to spare.
- Runs are limited to 5 minutes (`Scheduler:RunBudgetMinutes`); runs and queued runs that stop reporting back are marked failed after 15 minutes (`Scheduler:StaleAfterMinutes`).

## Monitoring and backups

- **Logs:** the API logs to the console (level Warning in Production). Look for `The task scheduler could not check for due tasks` (a database problem), `Could not email the result of run ...` (mail), `Gemini ...` failures and `Could not delete the files ...` (storage).
- **Provider quotas:** keep an eye on Gemini usage, the Tavily credits, the YouTube Data API quota (about 100 searches a day by default) and Fish Audio credit. When one runs out, the matching feature reports an error to the user instead of working.
- **Health:** there is no health endpoint yet. Add one (for example a `/health` route in `Program.cs` that checks the database) before putting the API behind a load balancer.
- **Backups:** back up the database (daily, with a tested restore). The bucket holds users' files; enable versioning or a replica if losing them matters. A database restore does not bring back files deleted from the bucket.

## Release checklist

1. `dotnet test backend/KaiNoteBook.sln`, `npm run typecheck`, `npm run lint` and `npm run build` pass.
2. If the drawing TypeScript changed, `npm run build:drawing` was run and the result committed.
3. New migrations are applied to production (before the backend update).
4. New settings are set in production; secrets are not in git.
5. Deploy the backend, check it starts and sign in works, then deploy the frontend.
6. Smoke test: sign in, create a notebook, send a chat message, run a task with **Run now**, check an email arrives.
7. Update the docs for anything that changed ([index.md](index.md#keeping-the-docs-true)).

## Suggested pipeline

Not in the repository yet. A first CI workflow (for example GitHub Actions) would, on every pull request:

1. `dotnet build` and `dotnet test` the backend solution.
2. `npm ci`, `npm run typecheck`, `npm run lint` and `npm run build` in `frontend/`.
3. Check the drawing script is up to date: run `npm run build:drawing` and fail if `git diff` shows a change.

and on a merge to the main branch, build and push the backend image and deploy both apps.
