import { findQuote } from "./evidence";

export type Criterion = { id: string; name: string; description: string; weight: number };
export type Rubric = { mustHaves: string[]; criteria: Criterion[] };
export type Recommendation = "shortlist" | "hold" | "reject";

/** What the Screener sends to save_screening. */
export type ScreeningDraft = {
  recommendation: Recommendation;
  summary: string;
  criteria: { id: string; score: number | null; quote: string | null; reason: string }[];
  must_haves: { text: string; met: boolean; quote: string | null }[];
  transferable: { reason: string; quote: string } | null;
};

export type ScoredCriterion = Criterion & { score: number | null; quote: string | null; reason: string };
export type Screening = {
  recommendation: Recommendation;
  aiRecommendation: Recommendation;
  overrideReason: string | null;
  summary: string;
  score: number;
  criteria: ScoredCriterion[];
  mustHaves: { text: string; met: boolean; quote: string | null }[];
  transferable: { reason: string; quote: string } | null;
};
export type Checked<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** Weighted score out of 100. No evidence counts as zero. */
export const weightedScore = (rows: { weight: number; score: number | null }[]) =>
  Math.round(rows.reduce((sum, r) => sum + (r.weight * (r.score ?? 0)) / 5, 0) * 100) / 100;

/**
 * Checks the AI's draft against the rubric and the CV. Errors go back to the AI to fix.
 * The AI never does the arithmetic, and never has the last word on a rejection.
 */
export function checkScreening(draft: ScreeningDraft, rubric: Rubric, cv: string): Checked<Screening> {
  const errors: string[] = [];
  const known = new Set(rubric.criteria.map((c) => c.id));
  for (const c of draft.criteria) if (!known.has(c.id)) errors.push(`${c.id} is not in the rubric. Remove it.`);

  const criteria = rubric.criteria.map((c): ScoredCriterion => {
    const given = draft.criteria.filter((d) => d.id === c.id);
    if (given.length !== 1) {
      errors.push(`${c.id} (${c.name}) must be scored exactly once.`);
      return { ...c, score: null, quote: null, reason: "" };
    }
    const { score, quote, reason } = given[0];
    if (score === null) return { ...c, score: null, quote: null, reason };
    if (!quote) errors.push(`${c.id} has a score, so it needs a quote from the CV. Use score null if there is no evidence.`);
    const found = quote ? findQuote(cv, quote) : null;
    if (quote && !found) errors.push(`${c.id}: the quote "${quote.slice(0, 80)}" is not in the CV. Copy the words exactly.`);
    return { ...c, score, quote: found, reason };
  });

  const mustHaves = rubric.mustHaves.map((text, n) => {
    const given = draft.must_haves[n];
    if (!given) {
      errors.push(`Must-have ${n + 1} ("${text}") was not checked. Return must-haves in the rubric's order.`);
      return { text, met: false, quote: null };
    }
    if (!given.met) return { text, met: false, quote: null };
    const found = findQuote(cv, given.quote);
    if (!given.quote) errors.push(`Must-have ${n + 1} is marked as met, so it needs a quote from the CV.`);
    else if (!found) errors.push(`Must-have ${n + 1}: the quote "${given.quote.slice(0, 80)}" is not in the CV. Copy the words exactly.`);
    return { text, met: true, quote: found };
  });

  let transferable: Screening["transferable"] = null;
  if (draft.transferable) {
    const quote = findQuote(cv, draft.transferable.quote);
    if (quote) transferable = { reason: draft.transferable.reason, quote };
    else errors.push(`The transferable experience quote is not in the CV. Copy the words exactly.`);
  }
  if (errors.length) return { ok: false, errors };

  let recommendation = draft.recommendation;
  let overrideReason: string | null = null;
  if (recommendation === "reject" && transferable) {
    recommendation = "hold";
    overrideReason = "The AI suggested Reject, but the CV shows relevant experience. A person must look at it.";
  } else if (recommendation === "shortlist" && mustHaves.some((m) => !m.met)) {
    recommendation = "hold";
    overrideReason = "The AI suggested Shortlist, but a must-have was not found in the CV. A person must look at it.";
  }
  return {
    ok: true,
    value: {
      recommendation, aiRecommendation: draft.recommendation, overrideReason,
      summary: draft.summary, score: weightedScore(criteria), criteria, mustHaves, transferable,
    },
  };
}
