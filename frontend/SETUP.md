# Project setup guide

Follow steps 1–6 to run the app on your computer. Steps 7 and 8 cover optional features and deployment.

## 1. What you need

| Need | Why |
| --- | --- |
| Node.js 20.9+ and npm | Runs the app |
| PostgreSQL database | Stores everything (used by the .NET backend) |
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

Use `.env`, not `.env.local`. Git ignores `.env`, so your keys stay private.

## 4. Fill in the required values

### App

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` |

The database connection is configured in the .NET backend (`ConnectionStrings:DefaultConnection`, in user secrets), not here.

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

The .NET backend owns the database. Apply its migrations from the repository root:

```bash
dotnet ef database update --project backend/src/KaiNoteBook.Infrastructure --startup-project backend/src/KaiNoteBook.Api
```

## 6. Run and check

```bash
npm run dev
```

Open <http://localhost:3000> and check that you can:

1. Sign in with Google (or continue as a guest).
2. Create a notebook and add text.
3. Upload an image.
4. Send a message to the AI agent (this needs a Google account).

### Plans and limits

The backend enforces the plans, so nothing is set in this app's `.env`:

| | Free | Pro ($29.99 a month) |
| --- | --- | --- |
| Notebooks | 5 | Unlimited |
| AI uses (chat, Explain, one voice-note session) | 20 a month, starting over on the account's monthly anniversary | Unlimited |
| Scheduled tasks that can exist at once | 2 | 50 |

Guests count as Free, but AI, scheduled tasks and voice notes need a Google account. Users with the Admin role get Pro for free, which is the easiest way to lift the limits while developing. Paying for Pro (Stripe) is not wired up yet.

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

Without an API key the backend only logs the emails. Sharing works either way; invited people just don't get a message. People can turn the invite and task emails off in Settings → Notifications, and a task can also turn off its own email.

### Voice notes

Speech-to-text runs in the .NET backend through [Fish Audio](https://docs.fish.audio) (`transcribe-2-pro`), so nothing is set in this app's `.env`. There is no free speech-to-text model: the API needs [API credit](https://fish.audio/app/developers/billing) (separate from subscription credit), billed per second of audio (about $0.06 per hour through 2026, $0.16 after). The browser detects speech locally and only sends spoken phrases, so silence isn't billed. Set these in the backend (user secrets or environment variables, e.g. `FishAudio__ApiKey`):

| Setting | Value |
| --- | --- |
| `FishAudio:ApiKey` | Fish Audio API key |
| `FishAudio:Model` | Optional. Defaults to `transcribe-2-pro`. |

For example: `dotnet user-secrets set "FishAudio:ApiKey" "<key>" --project backend/src/KaiNoteBook.Api`. Without a key, starting a voice note reports that voice notes aren't configured. Browsers only allow the microphone on `localhost` or HTTPS.

### Payments (Stripe)

Not wired up yet. Pro is a single plan at $29.99 a month; checkout, the billing portal and the webhook will live in the .NET backend, with their keys set there.

## 8. Deploy to Vercel

1. Import the repository into Vercel.
2. Add your environment variables. Set `NEXT_PUBLIC_APP_URL` to your HTTPS address with no slash at the end.
3. Apply the backend's migrations to the production database (`dotnet ef database update`). The build does not do this for you.
4. Replace `localhost` with your domain in CloudHike Auth and Storage.
5. Deploy, then repeat the checks in step 6.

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
| `relation "..." does not exist` | Apply the backend's migrations (`dotnet ef database update`) |
| Upload fails with a CORS error | Add your address to the allowed upload domains |
| Scheduled task never starts | Make sure the backend is running and `Scheduler:Enabled` isn't `false` |
| AI says "Sign in with Google to use AI" | Guests can't use AI, scheduled tasks or voice notes; sign in with Google |
| AI says you've used all your AI uses | The Free plan has 20 a month; they start over on the account's monthly anniversary |
| PDF has no readable text | Scanned PDFs without a text layer are not supported |
| Changed `.env`, nothing happened | Restart the server |
