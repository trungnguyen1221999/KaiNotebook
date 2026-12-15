# Kai NoteBook documentation

Start with the [README](../README.md) for what the product is and how the code is laid out. The pages below go deeper.

## Get started

| Page | Read it to |
| --- | --- |
| [setup.md](setup.md) | Install, configure, run and test the app on your computer |
| [architecture.md](architecture.md) | Understand how the code is organised and how a request travels through it |
| [glossary.md](glossary.md) | Look up a word this project uses |

## What the product does

| Page | Read it to |
| --- | --- |
| [business-logic.md](business-logic.md) | Learn the rules: accounts, plans and limits, sharing, the AI assistant, scheduled tasks, email |
| [admin-dashboard.md](admin-dashboard.md) | Learn the admin area: who can use it, each page, visitor analytics, changing keys and models without a restart, and what is not built yet |
| [roadmap.md](roadmap.md) | See what is built, what is not, the open questions and why each decision was made |

## Reference

| Page | Read it to |
| --- | --- |
| [configuration.md](configuration.md) | Change a number: plan limits, task timing, rate limits, with every default |
| [api-reference.md](api-reference.md) | Find an endpoint: its route, body, result and errors |
| [database.md](database.md) | See the tables, relationships, deletion rules and migrations |
| [external-services.md](external-services.md) | Set up and understand every outside service: Google, Gemini, Tavily, YouTube, Fish Audio, SendGrid, storage, Stripe, IPinfo |
| [ai-agent.md](ai-agent.md) | Understand the AI's prompt, tools and loop, and how to extend them |
| [drawing-engine.md](drawing-engine.md) | Work on the hand-drawn diagrams and illustrations the AI makes |
| [frontend.md](frontend.md) | Find your way around the Next.js app |

## Quality and operations

| Page | Read it to |
| --- | --- |
| [testing.md](testing.md) | Run and write tests, and check things by hand |
| [security.md](security.md) | See how the app is protected and what is still open |
| [deployment.md](deployment.md) | Put the app on a server |

## Keeping the docs true

- A rule that changes in code changes in [business-logic.md](business-logic.md) in the same commit. The numbers there come from constants named in the file, so search for the constant.
- A new endpoint goes in [api-reference.md](api-reference.md); a new table or column in [database.md](database.md); a new key or service in [external-services.md](external-services.md) and, if the app needs it to start, in [setup.md](setup.md).
- A decision that changes how things work goes in [roadmap.md](roadmap.md).
- Docs describe what the code does today. Anything not built yet is marked "not built yet" rather than written as if it exists.
- Link to code by folder or file name, not by line number, which changes.
