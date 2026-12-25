# Deployment

How to put the app on a server. The repository has a Dockerfile for each app, a `docker-compose.yml` that runs everything with one command, notes for deploying the API on Railway, a Netlify file for the web app, and a GitHub Actions pipeline. For configuration keys see [setup.md](setup.md) and [external-services.md](external-services.md).
- [What gets deployed](#what-gets-deployed)
- [Railway and Netlify, step by step](#railway-and-netlify-step-by-step)
- [Docker and docker compose](#docker-and-docker-compose)
- [Settings for production](#settings-for-production)
- [Building and running the backend](#building-and-running-the-backend)
- [Building and running the frontend](#building-and-running-the-frontend)
- [The database](#the-database)
- [Things that matter behind a proxy](#things-that-matter-behind-a-proxy)
- [Scaling and the scheduler](#scaling-and-the-scheduler)
- [Monitoring and backups](#monitoring-and-backups)
- [Release checklist](#release-checklist)
- [The pipeline](#the-pipeline)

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

The image is built from `backend/Dockerfile` (see [Docker and docker compose](#docker-and-docker-compose)). It listens on port 8080 as an unprivileged user, and `GET /health` answers `200` when the database can be reached, for a platform's health check.
The drawing engine is a script embedded in the Application assembly, so nothing extra is copied. If you change the TypeScript in `backend/drawing-engine`, rebuild the script (`npm run build:drawing`) **before** publishing and commit it.

## Building and running the frontend

```bash
cd frontend
npm ci
npm run build
npm start
```

Set `NEXT_PUBLIC_API_URL` when you build, since it is compiled into the browser bundle. `BACKEND_URL` is optional: the Next.js server uses it, when set, instead of `NEXT_PUBLIC_API_URL` to reach the API (inside Docker the API is a service name, not the address the browser uses). The AI and voice route handlers can run for up to 300 seconds, so a platform with a short function time limit must allow that (or the chat will be cut off).

## The database

- Create the empty database and a user with rights to create tables.
- Apply the migrations **before** starting the new backend version: `dotnet ef database update --project backend/src/KaiNoteBook.Infrastructure --startup-project backend/src/KaiNoteBook.Api` with the production connection string, or generate a script with `dotnet ef migrations script --idempotent` and run it with your usual tooling.
- Nothing applies migrations on startup **unless** `Database__MigrateOnStart=true` is set. That is meant for a single-instance setup where nobody can run `dotnet ef` (the Docker and Railway setups below set it); with several instances starting together EF takes a database lock, so it is still safe. The database address can be given as a `postgresql://user:password@host:port/name?sslmode=require` URL (what most hosts hand out) or as an Npgsql connection string.
- Adding a column with a default is safe to do before the code that uses it. Anything else needs a plan for the moment between the migration and the deploy.

## Railway and Netlify, step by step

The API runs on **Railway** and the web app on **Netlify** (from `frontend/`, described by `frontend/netlify.toml`). Railway builds the API **from the GitHub repository**: it finds `backend/Dockerfile` by itself, so there is no image to build or push (an image from a registry is only worth it when you want to pin an exact version). Railway also offers a one-click Postgres in the same project, which the API reaches over Railway's private network.

Each side needs the other's address, so the API goes first with a stand-in for the web app's address, and you come back to it once the web app exists:

1. **Push the repository to GitHub** (Railway and Netlify build from it). The Dockerfiles and the rebuilt `drawing-engine.js` have to be committed.
2. **Railway, create the project.** *New Project > Deploy from GitHub repo*, pick the repository. Open the service's *Settings* and set:
   - **Root Directory:** `backend` (the build log then says `Using detected Dockerfile!`).
   - **Healthcheck Path** (Deploy section): `/health`.
3. **Add the database.** In the same project: *New > Database > Add PostgreSQL*.
4. **Set the API's variables** (service > *Variables*). `${{Postgres.DATABASE_URL}}` is Railway's reference to the database service's address (use the name your database service has):

   | Variable | Value |
   | --- | --- |
   | `ConnectionStrings__DefaultConnection` | `${{Postgres.DATABASE_URL}}` |
   | `PORT` | `8080` (the port the image listens on) |
   | `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | `true` (behind Railway's proxy; without it the Google sign-in redirect address comes out wrong) |
   | `Database__MigrateOnStart` | `true` (nobody runs `dotnet ef` here) |
   | `Authentication__Google__ClientId`, `Authentication__Google__ClientSecret` | The Google OAuth client |
   | `Jwt__Secret` | A random string of at least 32 characters |
   | `Jwt__Issuer`, `Jwt__Audience` | `KaiNoteBook.Api`, `KaiNoteBook.Client` |
   | `Frontend__Origin` | For now `https://kainotebook.netlify.app` (or any address), no slash at the end. Changed in step 8 |
   | `Frontend__CallbackUrl` | For now that address plus `/auth/callback`. Changed in step 8 |
   | `Admin__Emails__0`, `Admin__Emails__1` | Your admin Google address, in both (so the two in `appsettings.json` are replaced) |

   Add the optional keys (`Gemini__ApiKey`, `S3__*`, `SendGrid__*`, `Stripe__*`...) when you want those features. The API needs a value for `Frontend__*` to start, which is why the first ones are stand-ins.
5. **Give the API an address.** Service > *Settings > Networking > Generate Domain*, with the port `8080`. You get `https://<name>.up.railway.app`. After the deploy (a few minutes for the first build) open `/health` there: it should answer `{"status":"ok"}`, and the tables are created.
6. **Google Cloud console.** Add `https://<railway address>/signin-google` as an authorized redirect URI of the OAuth client.
7. **Netlify, create the web app.** *Add new site > Import from Git*, pick the repository, set the **base directory to `frontend`** (the build command, the publish directory and the `@netlify/plugin-nextjs` plugin come from `netlify.toml`; leave the *Publish directory* field in Netlify empty). If a deploy says `0 new function(s) to upload` and the site answers `404` everywhere, the plugin did not run and Netlify published the source folder as a static site. The Railway address goes in `NEXT_PUBLIC_API_URL`: it is already set in `frontend/netlify.toml` (change it there, or override it under *Site configuration > Environment variables*). It is compiled into the browser bundle, so after changing it you must deploy again. Then deploy. You now have the site's address, `https://<name>.netlify.app` (the name can be changed under *Site configuration > Change site name*).
8. **Railway, point the API at the web app.** Set `Frontend__Origin` to the Netlify address and `Frontend__CallbackUrl` to it plus `/auth/callback`. Railway redeploys the API.
9. **Storage, allow the web app to upload.** Files go from the browser straight to the S3 bucket, so the bucket must name the web app's address. With CloudHike storage: *Storage > Settings > Allowed upload domains*, add https://<name>.netlify.app (no path) to the list **of the environment the bucket belongs to** (the one in the bucket's name: `...-dev` is Development) and Save. Localhost is already allowed there, which is why uploads work locally and fail on the deployed site with `No 'Access-Control-Allow-Origin' header`. With another S3 provider, add a CORS rule that allows PUT and GET from that origin.
10. **Check.** Open the Netlify site and try *Continue with Google* and *Explore the admin demo* at `/admin/sign-in`.

What to know about these two hosts:

- **Railway's Free plan puts services to sleep** after 5 to 10 minutes without outbound traffic, and its $5 of monthly usage stops the services when it is used up. The **Hobby plan (5 USD a month, which includes 5 USD of usage)** keeps services always on; an API like this one, with a Postgres next to it, is meant to fit in that. The scheduler only runs while the API is awake, so for scheduled tasks use Hobby. Check Railway's current prices and limits before you rely on them.
- **A Netlify function may run for 60 seconds** (a fixed limit), and a buffered request body may be 6 MB. Normal chats, voice phrases and documents fit; a very long agent run (several searches and drawings in one answer) or a chat with several large attachments can be cut. The `maxDuration = 300` the AI routes declare is not honoured there. If that bites, deploy the web app from `frontend/Dockerfile` on a host without such a limit, or let the browser call the API for chat (it would need a short-lived ticket instead of the session cookie, which is not built).
- **CORS origins.** The API allows `Frontend__Origin` and the addresses in `Frontend__AllowedOrigins__0`, `__1`... (`http://localhost:3000` by default, so a local frontend can use the deployed API). A Netlify deploy-preview address or a custom domain has to be added there, and to the Google sign-in it returns to the origin it started from.
- The API keeps nothing it needs on disk (files go to the S3 bucket).
## Docker and docker compose

| File | What it is |
| --- | --- |
| `backend/Dockerfile` | .NET 10 build, then the ASP.NET runtime image, as the unprivileged `app` user, port 8080 |
| `frontend/Dockerfile` | Node 22 build with `output: "standalone"`, then a small runtime image as the `node` user, port 3000. Needs `--build-arg NEXT_PUBLIC_API_URL=...` |
| `docker-compose.yml` | Postgres, the API and the web app, wired together |
| `docker-compose.env.example` | The settings compose needs; copy it to `docker.env` (git ignores it) |

```bash
cp docker-compose.env.example docker.env      # fill in the five required values
docker compose --env-file docker.env up --build
```

Then open <http://localhost:3000>. The API is at <http://localhost:8080>; add `http://localhost:8080/signin-google` to the Google client's redirect URIs. The tables are created on the first start (`Database__MigrateOnStart`), and the data lives in the `db-data` volume (`docker compose down -v` deletes it). *Explore the admin demo* works without any Google setting.

Inside compose the web server reaches the API as `http://api:8080` (`BACKEND_URL`) while the browser uses `http://localhost:8080` (`NEXT_PUBLIC_API_URL`, set at build time).
## Things that matter behind a proxy

- **TLS termination and client addresses.** The API calls `UseHttpsRedirection`. Behind a proxy that terminates TLS, set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` so the app sees the original scheme and does not redirect forever. The same setting makes the API see the real client address, which the rate limits use for signed-out callers and for new guest accounts, and which visitor tracking turns into a country and city; without it everyone shares the proxy's address (so every visit would look like it came from the proxy, and the map would show one place).
- **Rate limit counters** are kept in memory per instance ([configuration.md](configuration.md#rate-limiting)).
- **Streaming.** The AI chat is a long-lived streamed response. Do not let the proxy buffer it (the response already sends `X-Accel-Buffering: no`) and give it a read timeout above 120 seconds; a model call alone can take that long.
- **WebSockets.** The live pages connect **from the browser straight to the API** (`NEXT_PUBLIC_API_URL`, `wss://…/hubs/live` and `/hubs/me`), so the proxy must pass WebSocket upgrades and not close idle connections too soon (SignalR pings every 15 seconds). Without them the admin's Live View falls back to refreshing every 10 seconds and users simply get no toasts. With more than one API instance add a Redis backplane first ([roadmap.md](roadmap.md#not-built-yet)).
- **Request size.** The chat accepts up to 16 MB, Explain up to 12 MB and a voice phrase 2 MB. Raise the proxy's body limit to at least 16 MB for the chat route.
- **CORS** allows `Frontend:Origin` and `Frontend:AllowedOrigins`, so a second frontend address (a preview URL, a `www` variant) is blocked until it is added to the list.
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
- **Health:** `GET /health` answers `200` `{"status":"ok"}` when the database can be reached and `503` otherwise. Point the host's health check (and an uptime monitor) at it.
- **Backups:** back up the database (daily, with a tested restore). The bucket holds users' files; enable versioning or a replica if losing them matters. A database restore does not bring back files deleted from the bucket.

## Release checklist

1. The CI pipeline is green (it runs `dotnet test`, `npm run typecheck`, `npm run lint` and `npm run build`).
2. If the drawing TypeScript changed, `npm run build:drawing` was run and the result committed.
3. New migrations are applied to production (before the backend update).
4. New settings are set in production; secrets are not in git.
5. Deploy the backend, check it starts and sign in works, then deploy the frontend.
6. Smoke test: sign in, create a notebook, send a chat message, run a task with **Run now**, check an email arrives.
7. Update the docs for anything that changed ([index.md](index.md#keeping-the-docs-true)).

## The pipeline

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`:

1. **Backend:** restore, build and `dotnet test` the solution.
2. **Frontend:** `npm ci`, `npm run typecheck`, `npm run lint` and `npm run build`.
3. **Drawing script:** rebuilds `drawing-engine.js` with `npm run build:drawing` and fails if it differs from the committed one (run it after changing the TypeScript or the frontend's dependencies, and commit the result).
4. **Docker:** builds both images, without pushing them.

Deploying is done by the hosts: Railway rebuilds the API and Netlify rebuilds the web app on every push to the branch. Still to add: frontend tests, controller tests that start the API, and running the images in CI ([testing.md](testing.md#gaps)).