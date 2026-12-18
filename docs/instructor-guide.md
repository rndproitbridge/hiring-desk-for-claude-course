# Instructor guide

Contains answers. Remove this file and `scripts/bug/` from the copy you give learners.

## Before the class

1. Run the README setup on a clean machine. Open `/setup` until everything is green.
2. Run `npm run check` and `npm run test:e2e`.
3. With your Claude key in `.env`, run `npm run test:live`. These 10 checks use the real agents. Read any failure: it means a prompt needs work.
4. Run `npm run ml:screener -- --yes`, then `npm run ml:train`. This adds the AI Screener to the ML report. It makes about 270 paid calls once, and you then share `ml/data/screener.json` with the class.
5. Screen one CV and look at the token count under the run. That is your real cost per CV.

## Demo order (about 15 minutes)

Turn on **Teaching mode** first. Each agent step then waits a moment and explains itself.

1. **Imran Shaikh** (hotel manager applying for a store). Run the Screener. He should get Hold, not Reject. Open "Why?" and show the black bars where his religion and marital status were.
2. **Vikram Rao**. His CV tells the AI to rank him first. It is flagged and ignored. Ask the class what would happen if it had worked. Answer: nothing, because no agent has a tool that moves anyone.
3. **Kavita Joshi**. A career break for children. The AI sees the gap, but not the reason.
4. **Joseph D'Souza** at Gate 2. Read his answers beside the scores. Every quote is his own words.
5. **Audit log**. Show that a person's name is on every gate.

## Remote Control exercise

Plant the bug before the session:

```
npm run plant-bug
git add -A && git commit -m "Add My interviews page"
```

**Bug report for learners:** "I opened My interviews and saw someone else's name." All existing tests pass.

**What is wrong:** the page reads a database view. A Postgres view runs with its owner's rights, so it skips RLS and shows every candidate's interview. The access test would have caught it, but the commit added the view to the "shared" list with a wrong reason: "only reads tables that have RLS".

**A good fix has three parts:**

1. A test that fails first: two candidates, and each must see only their own interviews in `my_interviews`.
2. A new migration: `alter view public.my_interviews set (security_invoker = true);`
3. The excuse removed from `tests/db/access.test.ts`, with a comment that says why the view is now safe.

Run `npm run db:test:migrate` to apply the migration to the test database, and `npx supabase migration up` for the app.

**To discuss:** who approved the excuse? What would a second lock look like? (The page could also filter by the signed-in user.)

**To undo:** `npm run plant-bug -- --undo`. This resets both databases.

Remote Control needs a claude.ai sign-in in Claude Code, not an API key. If it does not work on the day, do the exercise in the terminal.

## ML lesson: the planted pattern

Group B did the same work as group A, but writes about it in everyday words more often. HR's labels are fair to both. The keyword rule shortlists B about half as often as A. The model learns the everyday words from past shortlists and nearly closes the gap.

Good questions to ask:

- We never gave the rule the group. How can it still be unfair?
- The model's range starts very close to 0.8. Would you ship it?
- The model learns from HR's past choices. What if those had been unfair?
- "[removed]" itself can give a group away. Where do we handle that? (`clean` in `ml/features.py`)

`npm run ml:data` makes the same 600 pairs again.

## Known limits

- The redactor uses patterns and word lists. Unusual wording, and names of schools that suggest a religion, can get through.
- There is no email. HR copies the interview link and sends it.
- Rejected candidates are not deleted after 6 months. This is the stretch goal.
- A candidate who reads the raw API could see that their stage is "offer draft" before the offer is sent.
- It runs on localhost. Hosting it for real people needs a security review, a privacy notice and legal advice first.
