import { findUnfairTerms } from "./jd";
import type { Checked, Criterion } from "./screening";

export type PlannedQuestion = { criterion_id: string; question: string };
export type Turn = { turn_no: number; speaker: "ai" | "candidate"; question_no: number; is_follow_up: boolean; content: string };

const PERSONAL = /\b(?:your age|how old|date of birth|married|marriage|husband|wife|children|kids|pregnan\w*|maternity|religion|religious|caste|community|native place|family (?:background|plans?|situation)|who (?:looks after|takes care))\b/i;

/** Questions an interviewer may not ask. */
export const isUnfairQuestion = (q: string) => PERSONAL.test(q) || findUnfairTerms(q).length > 0;

export function checkPlan(questions: PlannedQuestion[], criteria: Criterion[]): Checked<PlannedQuestion[]> {
  const errors: string[] = [];
  if (questions.length < 5 || questions.length > 7) errors.push(`Write 5 to 7 questions, not ${questions.length}.`);
  for (const c of criteria) if (!questions.some((q) => q.criterion_id === c.id)) errors.push(`${c.id} (${c.name}) has no question.`);
  questions.forEach((q, i) => {
    if (!criteria.some((c) => c.id === q.criterion_id)) errors.push(`Question ${i + 1} uses ${q.criterion_id}, which is not in the rubric.`);
    if (isUnfairQuestion(q.question)) errors.push(`Question ${i + 1} asks about something personal. Ask only about the work.`);
    if (q.question.length > 400) errors.push(`Question ${i + 1} is too long.`);
  });
  if (errors.length) return { ok: false, errors };
  // Keep one criterion's questions together, so it can be scored as soon as they are answered
  const order = criteria.map((c) => c.id);
  return { ok: true, value: [...questions].sort((a, b) => order.indexOf(a.criterion_id) - order.indexOf(b.criterion_id)) };
}

export type Next =
  | { do: "wait" }
  | { do: "ask"; questionNo: number }                       // nothing to consider, go to this question
  | { do: "consider"; questionNo: number; canFollowUp: boolean } // an answer just arrived
  | { do: "finish" };

/** Code runs the interview: the order, the follow-up limit and the ending. Claude only chooses words. */
export function nextStep(turns: Turn[], questionCount: number): Next {
  const last = turns.at(-1);
  if (!last) return { do: "ask", questionNo: 1 };
  if (last.speaker === "ai") return { do: "wait" };
  if (!last.is_follow_up) return { do: "consider", questionNo: last.question_no, canFollowUp: true };
  return last.question_no < questionCount ? { do: "ask", questionNo: last.question_no + 1 } : { do: "finish" };
}

/** The criterion that is ready to score once this question is finished, if any. */
export function readyToScore(plan: PlannedQuestion[], finishedQuestionNo: number): string | null {
  const id = plan[finishedQuestionNo - 1]?.criterion_id;
  return id && plan[finishedQuestionNo]?.criterion_id !== id ? id : null;
}

/** Everything said about one criterion. */
export const turnsFor = (turns: Turn[], plan: PlannedQuestion[], criterionId: string) =>
  turns.filter((t) => plan[t.question_no - 1]?.criterion_id === criterionId);
