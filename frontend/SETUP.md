# Project setup guide

Follow steps 1–6 to run the app on your computer. Steps 7 and 8 cover optional features and deployment.

## 1. What you need

| Need | Why |
| --- | --- |
| Node.js 20.9+ and npm | Runs the app |
| PostgreSQL database | Stores notebooks (shared with the .NET backend) |
| KaiNoteBook .NET backend (`backend/`) running | Sign-in (Google + guest) |
| [CloudHike](https://cloudhike.dev) project with Storage | File uploads (configured in the backend) |
| [Gemini API key](https://aistudio.google.com/apikey) | Powers the AI agent |

CloudHike can also host the PostgreSQL database.

## 2. Install

```bash
git clone https://github.com/rrs301/ai-gentic-notebook-yt.git
cd ai-gentic-notebook-yt
npm ci
```

## 3. Create your settings file

```bash
cp .env.example .env
```

Use `.env`, not `.env.local`: the database commands do not read `.env.local`. Git ignores `.env`, so your keys stay private.

## 4. Fill in the required values

### App and database

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` |
| `DATABASE_URL` | Your PostgreSQL connection string |
| `DIRECT_URL` | Direct (non-pooled) connection, used for migrations. With one connection string, use it for both. |

If a password contains special characters, URL-encode it. For example, `@` becomes `%40`.

### Sign-in

Sign-in (Google + guest) is handled by the KaiNoteBook .NET backend, not by this app directly — see `backend/` for its own setup (Google OAuth credentials, JWT secret). Point this app at it:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | The backend's URL, e.g. `https://localhost:7238` in local dev |

The backend's Google OAuth callback redirects back here at `http://localhost:3000/auth/callback`.

The backend's local HTTPS certificate is self-signed. The browser trusts it once you run
`dotnet dev-certs https --trust` (see `backend/README`), but this app's own server code
(server actions/components calling the backend with `fetch`) runs in Node, which doesn't
trust it the same way. Export the certificate once per machine and point Node at it:

```bash
dotnet dev-certs https --export-path frontend/certs/localhost-dev.pem --format Pem
```

`npm run dev` already points Node at it (`NODE_EXTRA_CA_CERTS=./certs/localhost-dev.pem` is set in the script,
because Node only reads that variable at startup, so putting it in `.env` has no effect). Without the exported
file, notebook actions (and anything else this app calls the backend for server-side) fail with
`TypeError: fetch failed` even though the backend itself is up. Restart `npm run dev` after exporting it.

### File storage

Covers, images and files are handled by the .NET backend, not this app. Set the bucket in the backend (user secrets or environment variables, e.g. `S3__Bucket`):

| Setting | Value |
| --- | --- |
| `S3:Endpoint` | Storage address |
| `S3:Region` | Region |
| `S3:Bucket` | Bucket name |
| `S3:AccessKeyId` | Access key |
| `S3:SecretAccessKey` | Secret key |

Without these the backend still starts, but anything that needs storage (custom covers, images, files) fails. Uploads go straight from the browser to storage using URLs the backend signs. Add your app's address under **Storage → Settings → Allowed upload domains** (CORS). When a notebook is deleted, the backend also deletes its cover and uploaded files.

### AI

AI runs in the .NET backend through [Google Gemini](https://aistudio.google.com/apikey), so nothing is set in this app's `.env`. Set these in the backend (user secrets or environment variables, e.g. `Gemini__ApiKey`):

| Setting | Value |
| --- | --- |
| `Gemini:ApiKey` | Gemini API key |
| `Gemini:Model` | The one model every AI feature uses. Defaults to `gemini-3.5-flash-lite`; change it here to switch. |
| `Gemini:BaseUrl` | Optional. Use a different Gemini-compatible address. |

For example: `dotnet user-secrets set "Gemini:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api`. Without a key the backend still starts and AI features report that AI isn't configured. The AI cursor's quick explanations, the notebook chat (including its diagrams, illustrations and illustrated notes) and scheduled tasks all run in the backend.

#### Web and YouTube search (optional)

The notebook AI can search the web and YouTube and cite links. Each search is only offered to the AI when its key is set (backend user secrets or environment variables):

| Setting | Value |
| --- | --- |
| `Tavily:ApiKey` | [Tavily](https://app.tavily.com) API key, for web search (free tier available) |
| `YouTube:ApiKey` | API key with the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) enabled, for video search (free daily quota). A Gemini key from AI Studio doesn't work for this. |

## 5. Create the database tables

```bash
npm run db:migrate
```

Use `db:migrate` every time. `db:push` changes tables without recording a migration, so mixing the two can make later migrations fail.

After changing `db/schema.ts`, run `npm run db:generate`, then `npm run db:migrate`.

## 6. Run and check

```bash
npm run dev
```

Open <http://localhost:3000> and check that you can:

1. Sign up and sign in.
2. Create a notebook and add text.
3. Upload an image.
4. Send a message to the AI agent.

Free accounts get 2 notebooks and 5 AI uses. To lift the AI limit while developing, add this to `.env`:

```env
AI_LIMITS_PAUSED=true
```

It only works with `npm run dev`.

## 7. Optional features

Without these values, only the matching feature is off.

### Scheduled tasks

Scheduled tasks run inside the .NET backend: a background service checks for due tasks every 30 seconds, so nothing is set in this app's `.env` and no outside scheduler or tunnel is needed. The backend has to be running at the time a task is due. A run needs the Gemini key (and, to search, the Tavily and YouTube keys above). Tasks can run every 15 minutes at most; each run can last up to 5 minutes.

To stop an instance from starting tasks (for example a second copy sharing the same database), set `Scheduler:Enabled` to `false` in the backend.

When a run finishes, the owner gets an email with a summary and a link to the notebook (or the reason it failed) unless they turn it off on the task. Guests have no email address, so the form asks them to sign in with Google. It uses the SendGrid settings below.

### Share and task emails

Emails are sent by the .NET backend through [SendGrid](https://sendgrid.com): notebook invites, and the "your scheduled task finished" notice. Set these in the backend (user secrets or environment variables, e.g. `SendGrid__ApiKey`):

| Setting | Value |
| --- | --- |
| `SendGrid:ApiKey` | SendGrid API key with Mail Send permission |
| `SendGrid:FromEmail` | A sender address verified in SendGrid |
| `SendGrid:FromName` | Optional display name. Defaults to `Kai NoteBook`. |

Without an API key the backend only logs the emails. Sharing works either way; invited people just don't get a message. `EMAIL_API_URL` and `EMAIL_API_KEY` in this app now only send task-failure notifications.

### Voice notes

Speech-to-text runs in the .NET backend through [Fish Audio](https://docs.fish.audio) (`transcribe-2-pro`), so nothing is set in this app's `.env`. There is no free speech-to-text model: the API needs [API credit](https://fish.audio/app/developers/billing) (separate from subscription credit), billed per second of audio (about $0.06 per hour through 2026, $0.16 after). The browser detects speech locally and only sends spoken phrases, so silence isn't billed. Set these in the backend (user secrets or environment variables, e.g. `FishAudio__ApiKey`):

| Setting | Value |
| --- | --- |
| `FishAudio:ApiKey` | Fish Audio API key |
| `FishAudio:Model` | Optional. Defaults to `transcribe-2-pro`. |

For example: `dotnet user-secrets set "FishAudio:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api`. Without a key, starting a voice note reports that voice notes aren't configured. Browsers only allow the microphone on `localhost` or HTTPS.

### Stripe payments

1. Create two recurring prices: **$5 per month** and **$39.99 per year**.
2. Turn on the **Customer portal** in Stripe's billing settings.
3. Add a webhook for `https://your-domain.com/api/stripe/webhook` with these events:
   - `checkout.session.completed`
   - `customer.subscription.created`, `.updated`, `.deleted`, `.paused` and `.resumed`
   - `invoice.paid`
   - `invoice.payment_failed`
4. Fill in the values:

| Variable | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | Secret key |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret |
| `STRIPE_PRICE_MONTHLY` | Monthly price ID |
| `STRIPE_PRICE_YEARLY` | Yearly price ID |

To test on your computer, run this and use the secret it prints as `STRIPE_WEBHOOK_SECRET`:

```bash
stripe listen --forward-to localhost:3000/api/stripe/webhook
```

## 8. Deploy to Vercel

1. Import the repository into Vercel.
2. Add your environment variables. Set `NEXT_PUBLIC_APP_URL` to your HTTPS address with no slash at the end.
3. Leave out `JOBS_TARGET_URL`, or set it to the same address.
4. Run `npm run db:migrate` against the production database. The build does not do this for you.
5. Replace `localhost` with your domain in CloudHike Auth, Storage and Connect, and in Stripe.
6. Deploy, then repeat the checks in step 6.

Agent and scheduled task routes can run for 300 seconds. Make sure your Vercel plan allows that.

Before deploying, run:

```bash
npm run lint
npm run typecheck
npm run build
```

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `AI is not configured` | Set the key named in the message, then restart |
| `NEXT_PUBLIC_API_URL` not set / sign-in redirects fail | Make sure the .NET backend is running and `NEXT_PUBLIC_API_URL` points to it |
| `relation "..." does not exist` | Run `npm run db:migrate` |
| Migration cannot connect | Check `DIRECT_URL`, and use `.env` |
| Upload fails with a CORS error | Add your address to the allowed upload domains |
| Scheduled task never starts | Set `JOBS_TARGET_URL` to a public address |
| Task returns `Bad signature` | Make sure `JOBS_API_KEY` belongs to the same Jobs service |
| Stripe returns `Invalid signature` | Use the secret from the running webhook or `stripe listen` |
| PDF has no readable text | Scanned PDFs without a text layer are not supported |
| Changed `.env`, nothing happened | Restart the server |
