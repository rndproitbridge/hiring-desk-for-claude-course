# HireDesk

An AI HR assistant for small companies. It writes the job post, screens CVs, runs a short text interview, drafts the offer and helps the new joiner settle in. A person makes every decision.

Runs on your own computer. All people, CVs and companies in it are made up.

## Set up

You need [Node 24](https://nodejs.org), [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running), and a Claude API key with a monthly limit. Python 3.11 or newer is only for the ML part.

```
npm install
npm run db:start          # the app's database. The first time downloads a lot
npm run db:test:start     # a separate database for tests
npm run env:local         # writes the database keys to .env
npm run db:reset          # creates the tables and loads the demo data
npm run dev               # http://localhost:3000
```

Put your Claude key in `.env` as `ANTHROPIC_API_KEY`, then restart `npm run dev`. Open <http://localhost:3000/setup> to see what is ready and what is missing.

Never commit `.env` or paste a key into a chat.

## Try it

Every demo account uses the password `Demo-pass-2026`.

| Sign in as | Email | Start with |
| --- | --- | --- |
| HR, FreshMart | hr@freshmart.example | Pipeline: open Imran Shaikh and run the Screener |
| Hiring manager, FreshMart | manager@freshmart.example | The same pages, without the decisions |
| HR, Nimbus | hr@nimbus.example | Nisha Agarwal is waiting for an offer |
| New joiner | neha.kulkarni@example.com | The checklist and the Onboarding Buddy |

To be a candidate, open a job from the home page in a private window and upload a CV from `seed/cvs/`.

Applicants who start further along have example results written by hand, so their activity panel is empty. Every other result comes from Claude.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | Rules, database access and agents, with scripted replies. Free |
| `npm run test:e2e` | The whole journey in a real browser. Run `npx playwright install chromium` once first. Free |
| `npm run check` | Types, lint and `npm test` |
| `npm run test:live` | The real agents against fixed cases. Uses your Claude key and costs money |

## ML lesson

```
npm run ml:setup     # once
npm run ml:train     # trains, checks for bias, writes ml/report.json
npm run ml:score     # adds the model's score to the demo applicants
```

The report is at `/staff/ml`.

## Where to read more

- [What it does](docs/product-spec.md), [the hiring rules](docs/hiring-rules.md), [the data](docs/data-model.md), [what appears on screen](docs/process-view.md)
- [Instructor guide](docs/instructor-guide.md)

## If something goes wrong

| Problem | Fix |
| --- | --- |
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it says it is running |
| A port is already in use | Another program or Supabase project is using it. Stop that one, or change the ports in `supabase/config.jsonc` and run `npm run env:local` |
| "The AI agent account could not sign in" | `AGENT_ACCOUNT_SECRET` changed. Run `npm run seed` |
| An agent says it needs a key | Add `ANTHROPIC_API_KEY` to `.env` and restart `npm run dev` |
| The demo data is messy | `npm run db:reset` |
