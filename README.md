# HireDesk

An AI HR assistant for small companies. It writes the job post, screens CVs, runs a short text interview, drafts the offer and helps the new joiner settle in. A person makes every decision.

The app's data lives in a hosted Supabase project. All people, CVs and companies in it are made up.

## Set up

You need [Node 24](https://nodejs.org), a Claude API key with a monthly limit, and a Supabase project. [Docker Desktop](https://www.docker.com/products/docker-desktop/) is for running the app in a container and for the test database. Python 3.11 or newer is only for the ML part.

### 1. The Supabase project

1. Create a project at [supabase.com](https://supabase.com). Use a project of its own: HireDesk's sign-ups would mix with another app's users.
2. Apply the 3 files in `supabase/migrations/` in order (SQL editor, or `supabase db push` after `supabase link`).
3. In **Authentication, Sign In / Providers, Email**, turn **Confirm email** off. Candidates make their account when they apply, and must be signed in straight away.
4. Copy `.env.example` to `.env` and fill in, from **Project Settings, API Keys**:
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (the secret key; only `npm run seed` and the ML scripts use it, never the app)
   - `AGENT_ACCOUNT_SECRET`: any long random text
   - `ANTHROPIC_API_KEY`

### 2. The app

```
npm install
npm run seed              # loads the demo companies, jobs and applicants into the project
npm run dev               # http://localhost:3000
```

Open <http://localhost:3000/setup> to see what is ready and what is missing.

Never commit `.env` or paste a key into a chat.

### Run it in Docker instead

With `.env` filled in:

```
docker compose up --build -d   # http://localhost:3000
docker compose logs -f app     # watch the server
docker compose down            # stop it
```

The image holds only the app. It talks to the Supabase project in `.env`. The Supabase URL and publishable key are built into the image, so rebuild (`--build`) after changing them. The Claude key and agent secret are passed in when the container starts and are never stored in the image; the Supabase secret key is not passed in at all. Set `HIREDESK_PORT=3100` in `.env` if port 3000 is taken.

### A local database instead (offline)

`npm run db:start`, then `npm run env:local` and `npm run db:reset`. `env:local` leaves `.env` alone while it points at a hosted project, so clear `NEXT_PUBLIC_SUPABASE_URL` first.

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
