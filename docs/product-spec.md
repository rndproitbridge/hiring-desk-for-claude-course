# HireDesk product spec

HireDesk gives a 10-100 person company an AI HR assistant. It writes the job description, screens CVs, runs a short text interview, drafts the offer and helps the new joiner settle in. **A person makes every hiring decision.**

## Roles

| Role | Account | What they can do |
| --- | --- | --- |
| HR admin | Member of one company | Everything in their company; the only role that passes a gate |
| Hiring manager | Member of one company | Read applications, screenings and interviews for the jobs assigned to them |
| Candidate | Signs up when applying | Apply, take the interview, answer the offer, withdraw |
| New joiner | The same account as the candidate | Opens up when the application reaches Onboarding |
| AI agent | One account per company, used only by the server | Saves agent work. Cannot pass a gate, read original CVs or open onboarding documents |

## Stages

`applied -> screened -> interview_invited -> interviewed -> offer_drafted -> offer_sent -> onboarding -> joined`

Ends early at `rejected`, `offer_declined` or `withdrawn`. The full list of allowed moves is in [data-model.md](data-model.md).

## The six steps

1. **Job post.** HR types rough notes. The JD Writer drafts a job description, must-haves and a weighted rubric. HR edits and publishes. Nothing is public before that.
2. **Apply.** The public job page takes name, phone, CV and consent. The candidate creates an account in the same form.
3. **Screen.** The CV is redacted, then the Screener compares it with the rubric and recommends Shortlist, Hold or Reject, with a quote for every score. **Gate 1: HR decides.**
4. **Interview.** After approving, HR creates a private link and sends it. The candidate takes a text interview: 5-7 questions, at most one follow-up each, 20 minutes at most. They can ask for a human instead at any point. **Gate 2: HR decides.**
5. **Offer.** HR enters salary and joining date. The Offer Writer drafts the letter. **Gate 3: HR approves and sends.** The candidate accepts or declines.
6. **Onboarding.** Documents, forms, policy sign-off and a Day-1 plan. The Onboarding Buddy answers questions from the company handbook only.

## Words that need a precise meaning

- **Hold** is a recommendation, not a stage. The application stays in `screened` until HR decides.
- **The link works once** means one attempt. The same candidate can refresh or come back until time runs out. Nobody else can open it. HR can issue a new link, which cancels the old one.
- **No consent** means we keep the name and the answer "no consent". No CV is stored and nothing is screened.
- **Masked** means the database holds only the last 4 digits. The document itself is in a private bucket that only HR and its owner can open.
- **Nudges** run when HR clicks "Check onboarding". Nothing is scheduled on localhost.

## Out of scope

Hosting, billing, legal paperwork, real email, voice or video, payroll, leave and attendance.
