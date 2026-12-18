# Process view

Every step HireDesk takes is shown on screen as it happens. An agent step that is not saved as an `agent_steps` row is a bug.

## What a step is

| Field | Meaning |
| --- | --- |
| kind | `read`, `think`, `tool`, `result` or `decision` |
| summary | One plain-English line: "Scored 'Store operations' 4/5" |
| explanation | One line for Teaching mode: why the agent does this |
| detail | The evidence behind it, shown on click |

`think` shows Claude's own summary of its thinking. The raw thinking is never returned by the API.

A run is `running`, `done` or `failed`. It never stays `running` after an error. It ends with a summary card: steps, time and tokens.

## Screens

| Screen | Shows |
| --- | --- |
| Pipeline board | One column per stage, cards move live, gates drawn as locked doors |
| Activity panel | Live steps beside the candidate or job |
| "Why?" drawer | Rubric line, quote, and what was removed from the CV |
| Gate card | The recommendation, the evidence, Approve and Reject |
| Interview live view | Transcript line by line, scores filling in beside it |
| Candidate timeline | Every event for one person, from `audit_log` |
| Onboarding progress | One bar per joiner, with nudges sent |
| ML report | Baseline, model and Screener compared; shortlist rate per group |

## Teaching mode

A switch in the header, for the whole company. It adds 1.5 seconds before each step and shows the explanation line. It never changes what an agent does.
