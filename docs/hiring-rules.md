# Hiring rules

These affect people's livelihoods. Each rule is enforced in code, has a test, and is visible on screen.

| # | Rule | Enforced by |
| --- | --- | --- |
| 1 | **Humans decide.** Gates 1, 2 and 3 need a named HR user, and the decision is logged | `move_application()` in the database. There is no other way to change a stage |
| 2 | **Blind screening.** Protected details are removed before any agent sees a CV | `src/lib/rules/redact.ts`, plus a test that inspects everything sent to Claude |
| 3 | **Never auto-reject a transferable background.** Reject becomes Hold when relevant experience is found | `src/lib/rules/screening.ts` |
| 4 | **Say it is an AI, and ask.** The interview cannot start without consent, and "Request a human interview" is on every screen | `start_interview()` and the interview page |
| 5 | **Text only.** No video, voice, emotion or personality reading. Spelling, grammar and typing speed are never scored unless the rubric says the role needs written English | Interviewer prompt; scores must match a rubric criterion |
| 6 | **Evidence or it didn't happen.** Every score has a quote that appears word for word in the CV or the candidate's own answers | `src/lib/rules/evidence.ts` |
| 7 | **Sensitive documents.** PAN, Aadhaar and bank numbers are stored as the last 4 digits | Database check, private bucket. The Buddy sees checklist titles and status only |
| 8 | **Retention.** Rejected candidates are deleted after 6 months | Stretch goal, not built |
| 9 | **One rubric for everyone.** A rubric has 3 to 6 criteria and is frozen when the job is published | Database policy on `rubrics` |
| 10 | **Audit log.** Every recommendation, decision and refused attempt is recorded and cannot be edited | `audit_log` is insert-only |

## What the redactor removes

Name, email, phone, links, postal address, date of birth, age, gender and pronouns, marital status, children, family members' names, religion, caste or community, nationality, photo captions, and the words that make an institution's name reveal gender or religion (for example "Women's"). Each is replaced with `[removed]`.

**Known limit:** the redactor uses patterns and word lists, so unusual phrasing can get through. HR sees what was removed, and the model is told never to infer protected details.

## Words a job description may not contain

Age limits, gender, marital status, religion, caste, "young", "energetic", "digital native", "recent graduates only", "native speaker" and similar. `src/lib/rules/jd.ts` holds the list. A draft that contains one is sent back to the JD Writer, and HR cannot publish one either.

## Instructions hidden in a CV

CV text, interview answers and handbook text are data. They are wrapped in tags, and the prompt says not to follow them. Suspicious lines are also flagged by code and shown to HR. Even if a model were fooled, it has no tool that moves a candidate.
