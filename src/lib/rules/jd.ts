import type { Checked, Criterion } from "./screening";

export type JobDraft = {
  title: string;
  location: string;
  jd_text: string;
  must_haves: string[];
  criteria: { name: string; description: string; weight: number }[];
};
export type CheckedJob = Omit<JobDraft, "criteria"> & { criteria: Criterion[] };

const UNFAIR =
  /\b(?:young(?:er)?|youthful|energetic|dynamic young|digital native|recent graduates? only|freshers only|mature candidates?|age(?:d)?:? ?(?:\d{2} ?(?:-|–|to) ?\d{2}|(?:below|under|above|over|limit)(?: \d{2})?)|(?:below|under) \d{2} years(?: old)?|(?:fe)?males?|gentlem[ae]n|lad(?:y|ies)|he|she|his|her|him|salesman|saleswoman|handsome|beautiful|good[- ]looking|presentable appearance|(?:un)?married|bachelors? only|hindus?|muslims?|christians?|sikhs?|jains?|brahmins?|upper caste|own religion|native (?:\w+ )?speakers?|mother tongue|able-bodied|no maternity)\b/gi;

// "We hire regardless of gender or religion" is a promise, not a requirement.
const PROMISE = /[^.!?\n]*\b(?:regardless of|irrespective of|equal[- ]opportunit\w*|do(?:es)? not discriminate|without regard to)\b[^.!?\n]*[.!?]?/gi;

/** Terms a job post may not contain, in lower case, each listed once. */
export function findUnfairTerms(text: string): string[] {
  return [...new Set([...text.replace(PROMISE, " ").matchAll(UNFAIR)].map((m) => m[0].toLowerCase()))];
}

export function checkJobDraft(draft: JobDraft): Checked<CheckedJob> {
  const errors: string[] = [];
  const total = draft.criteria.reduce((sum, c) => sum + c.weight, 0);
  if (draft.criteria.length < 3 || draft.criteria.length > 6) errors.push("Use 3 to 6 criteria.");
  if (total !== 100) errors.push(`The weights add up to ${total}. They must add up to 100.`);
  if (draft.criteria.some((c) => !Number.isInteger(c.weight) || c.weight < 1)) errors.push("Every weight must be a whole number above 0.");
  if (draft.jd_text.trim().length < 50) errors.push("The job description is too short.");
  if (draft.title.trim().length < 2) errors.push("The job needs a title.");
  const everything = [draft.title, draft.jd_text, ...draft.must_haves, ...draft.criteria.flatMap((c) => [c.name, c.description])];
  const unfair = findUnfairTerms(everything.join("\n"));
  if (unfair.length) errors.push(`Remove wording that could exclude people unfairly: ${unfair.join(", ")}.`);
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { ...draft, criteria: draft.criteria.map((c, i) => ({ id: `c${i + 1}`, ...c })) } };
}
