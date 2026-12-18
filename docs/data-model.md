# Data model

Every table has `company_id` and Row Level Security. The SQL is in `supabase/migrations/`.

## Who can read what

| Table | HR admin | Hiring manager | Candidate | AI agent |
| --- | --- | --- | --- | --- |
| companies | own | own | if it has an open job, or they applied | own |
| members | own company | own company | no | own company |
| jobs | own company | own company | open jobs, and jobs they applied to | own company |
| job_notes, rubrics | own company | own company | no | own company |
| candidates, applications | own company | their jobs | own | own company |
| cv_texts (original) | own company | no | no | **insert only** |
| cv_redactions, screenings | own company | their jobs | no | own company |
| interviews, interview_turns | own company | their jobs | own | own company |
| interview_plans, interview_scores | own company | their jobs | no | own company |
| decisions | own company | their jobs | no | no |
| offers | own company | no | own, once sent | own company |
| onboarding, onboarding_items | own company | no | own | own company |
| handbook_sections | own company | own company | once onboarding | own company |
| buddy_messages | own company | no | own | own company |
| agent_runs, agent_steps | own company | their jobs | no | own company |
| audit_log | own company | their jobs | no | no |

Open jobs are public on purpose, so another company's *open* job can be read by anyone. Drafts cannot.

**Why some tables are split.** RLS protects rows, not columns. A candidate may read their interview but not its scores, so the scores live in another table. The same goes for the rubric, HR's notes and the original CV.

## Files

| Bucket | Path | Who can read |
| --- | --- | --- |
| `cvs` | `{company}/{application}/{file}` | HR, the job's hiring manager, the owner |
| `onboarding` | `{company}/{application}/{file}` | HR and the owner only |

Both are private, limited to 5 MB, and opened through links that last 60 seconds.

## Allowed stage changes

Only `move_application()` changes a stage. It locks the row, checks the move, records the decision and writes the audit log in one transaction. A refused move changes nothing and is logged too.

| From | To | Who | Condition |
| --- | --- | --- | --- |
| applied | screened | AI agent | Consent given, CV present, screening saved |
| screened | interview_invited | HR admin | Gate 1 approve |
| screened | rejected | HR admin | Gate 1 reject |
| interview_invited | interviewed | AI agent | Interview finished and scored |
| interview_invited | interviewed | HR admin | Candidate asked for a human; notes recorded |
| interviewed | offer_drafted | HR admin | Gate 2 approve |
| interviewed | rejected | HR admin | Gate 2 reject |
| offer_drafted | offer_sent | HR admin | Gate 3 approve; letter present |
| offer_drafted | rejected | HR admin | Gate 3 reject |
| offer_sent | onboarding | Candidate | Accepts |
| offer_sent | offer_declined | Candidate | Declines |
| onboarding | joined | HR admin | Every checklist item done |
| any open stage | withdrawn | Candidate | - |

Open stages are everything except joined, rejected, offer_declined and withdrawn.

`src/lib/rules/stages.ts` holds the same table so the screen knows which buttons to show. A test fails if the two ever differ.
