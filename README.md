# Kai NoteBook

A digital notebook with a built-in AI agent. The agent can answer questions, write on your pages, draw diagrams, browse the web, and run tasks on a schedule.

Built with Next.js 16, React 19, PostgreSQL and the OpenAI SDK (pointed at Gemini or the CloudHike AI gateway).

| Guide                  | Read it to                                               |
| ---------------------- | -------------------------------------------------------- |
| [SETUP.md](SETUP.md)   | Install, configure and deploy the app                    |
| [prompt.md](prompt.md) | See every AI prompt, what it is for and how to change it |

## Features

- **Notebook workspace:** text, sticky notes, lists, tables, code, equations, shapes, links, images, files and ink drawing.
- **15 page templates:** planners, Cornell notes, research, project plans and more.
- **AI agent:** _chat_ mode answers questions; _write_ mode edits the page.
- **AI drawing:** diagrams, labeled illustrations and full sketchnote pages.
- **Documents:** attach a PDF, Word or text file (up to 5 MB) and ask about it.
- **AI cursor:** select anything on a page, then explain it or ask about it.
- **Cloud browser:** watch the agent browse the web live, and take over for sign-ins.
- **Scheduled tasks:** the agent works at set times and saves results to a notebook.
- **Voice notes:** speech becomes text on the page.
- **Sharing and export:** invite people by email, or export your pages.
- **Plans:** Free, Monthly and Yearly, paid through Stripe.
- **CloudHike Connect:** users can keep their data on their own backend.
- **Installable app (PWA):** includes an offline page.

## Quick start

You need Node.js 20.9 or newer and npm. You also need a PostgreSQL database, a CloudHike project with Auth and Storage, and a Gemini API key.

Open <http://localhost:3000>. See [SETUP.md](SETUP.md) for where each value comes from.

## Tech stack

| Part             | Tool                                               |
| ---------------- | -------------------------------------------------- |
| App              | Next.js 16 (App Router), React 19, TypeScript      |
| Styling          | Tailwind CSS 4, shadcn, Base UI                    |
| Database         | PostgreSQL with Drizzle ORM                        |
| Sign-in          | CloudHike Auth (email and Google)                  |
| File storage     | CloudHike Storage (S3-compatible)                  |
| AI               | Gemini, or Claude through the CloudHike AI gateway |
| Web browsing     | Browserbase with Playwright                        |
| Background tasks | CloudHike Jobs                                     |
| Email            | CloudHike Email                                    |
| Payments         | Stripe                                             |
| Speech to text   | Fish Audio                                         |

## Commands

| Command               | What it does                                     |
| --------------------- | ------------------------------------------------ |
| `npm run dev`         | Start the development server                     |
| `npm run build`       | Build for production                             |
| `npm start`           | Run the production build                         |
| `npm run lint`        | Check code style                                 |
| `npm run typecheck`   | Check TypeScript types                           |
| `npm run db:generate` | Create a migration after changing `db/schema.ts` |
| `npm run db:migrate`  | Apply migrations to the database                 |
| `npm run db:push`     | Push the schema directly, without a migration    |
| `npm run db:studio`   | Browse the database                              |

## Project structure

```text
app/                 Pages and API routes
  (auth)/            Sign-in and sign-up
  dashboard/         Notebooks, tasks, pricing and settings
  notebooks/[id]/    Notebook workspace
  api/               Agent, assets, jobs, Stripe and voice endpoints
components/          UI, grouped by feature
db/                  Database connection and schema
drizzle/             Database migrations
lib/
  agent/             AI prompts, tools, skills and the agent loop
  auth/              Sign-in and sessions
  backend/           CloudHike Connect
  billing/           Plans, limits and Stripe
  browser/           Cloud browser
  data/              Picks which backend holds a user's data
  notebooks/         Pages, elements, templates and drawing
  scheduler/         Scheduled tasks
  storage/           File storage
  voice/             Voice note sessions
public/              Icons, service worker and offline page
proxy.ts             Sends signed-out visitors to sign-in
```

## How an AI request works

1. The browser sends your message and the current page to the server.
2. The server checks your sign-in and plan limit.
3. It builds the prompt and sends it to the AI model.
4. The model answers, or calls tools such as "add element" or "draw diagram".
5. The server checks each tool call and streams the result to your page.

See [prompt.md](prompt.md) for the prompts used in step 3.

## Security

Never commit `.env`. Only variables that start with `NEXT_PUBLIC_` are safe for the browser; keep every other key on the server.
