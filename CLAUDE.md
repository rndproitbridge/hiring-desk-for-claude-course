# HireDesk

AI-assisted hiring micro-SaaS. The app database is a hosted Supabase project; tests use a local one. Read `docs/product-spec.md`, `docs/hiring-rules.md`, `docs/data-model.md` and `docs/process-view.md` before any task. The docs decide; if code and docs disagree, say so.

@AGENTS.md

## Rules

- AI recommends. Only HR moves a candidate through Gates 1-3, and only through `move_application()`.
- Every table has `company_id` and RLS. A new table needs its policies and a tenant test in the same commit.
- The app uses the signed-in user's Supabase session, or the company's AI agent account for agent work (`src/lib/supabase/agent.ts`). The secret key is for `scripts/` only, never `src/`.
- Agent work is never saved with a candidate's session. They could forge it from the browser.
- Call Claude only through `src/agents/runtime.ts`, on the server. Every step writes an `agent_steps` row.
- Never send an original CV to Claude. Only `cv_redactions.redacted_text`.
- Check who the user is inside every page and server action. `src/proxy.ts` only refreshes the session.
- Write tests before features. A slice is done only when `npm test` is green.
- Tests use scripted agents and the test database. They never call Claude and never touch demo data.

## Commands

```
npm run db:test:start   separate test database, local in Docker
npm run seed            load demo data into the app's hosted Supabase project (.env)
npm run dev             http://localhost:3000
docker compose up --build -d   the app in a container, using the hosted project
npm test                logic + database tests
npm run test:e2e        browser tests
npm run check           types + lint + tests
npm run test:live       real agents; costs money, so only when asked
```

## Where things live

`src/lib/rules/` plain logic, no database · `src/lib/data/` reads, each checks access · `src/app/**/actions.ts` writes · `src/agents/` one folder per agent · `supabase/migrations/` tables and policies
