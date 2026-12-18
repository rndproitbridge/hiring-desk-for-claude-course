// The same table as public.stage_moves in the database. The database decides;
// this copy tells the screen which buttons to show. tests/db/stages.test.ts compares them.

export const STAGES = [
  "applied", "screened", "interview_invited", "interviewed", "offer_drafted",
  "offer_sent", "onboarding", "joined", "rejected", "offer_declined", "withdrawn",
] as const;
export type Stage = (typeof STAGES)[number];
export type Actor = "hr_admin" | "hiring_manager" | "ai_agent" | "candidate";
export type Move = { from: Stage; to: Stage; actor: Actor; gate?: 1 | 2 | 3; decision?: "approve" | "reject" };

export const BOARD_STAGES = STAGES.slice(0, 8);
const CLOSED: readonly Stage[] = ["joined", "rejected", "offer_declined", "withdrawn"];
export const isOpen = (stage: Stage) => !CLOSED.includes(stage);

export const STAGE_LABELS: Record<Stage, string> = {
  applied: "Applied", screened: "Screened", interview_invited: "Interview", interviewed: "Interviewed",
  offer_drafted: "Offer draft", offer_sent: "Offer sent", onboarding: "Onboarding", joined: "Joined",
  rejected: "Not selected", offer_declined: "Offer declined", withdrawn: "Withdrawn",
};

export const GATES: Record<1 | 2 | 3, { stage: Stage; question: string }> = {
  1: { stage: "screened", question: "Invite this candidate to interview?" },
  2: { stage: "interviewed", question: "Make this candidate an offer?" },
  3: { stage: "offer_drafted", question: "Send this offer letter?" },
};
/** Stages where a candidate waits for a person. */
export const GATE_STAGES: Stage[] = [GATES[1].stage, GATES[2].stage, GATES[3].stage];
const GATE_OF: Partial<Record<Stage, 1 | 2 | 3>> = { screened: 1, interviewed: 2, offer_drafted: 3 };
/** Which gate a candidate in this stage is waiting at, if any. */
export const gateAt = (stage: Stage) => GATE_OF[stage];

export const MOVES: Move[] = [
  { from: "applied", to: "screened", actor: "ai_agent" },
  { from: "screened", to: "interview_invited", actor: "hr_admin", gate: 1, decision: "approve" },
  { from: "screened", to: "rejected", actor: "hr_admin", gate: 1, decision: "reject" },
  { from: "interview_invited", to: "interviewed", actor: "ai_agent" },
  { from: "interview_invited", to: "interviewed", actor: "hr_admin" },
  { from: "interviewed", to: "offer_drafted", actor: "hr_admin", gate: 2, decision: "approve" },
  { from: "interviewed", to: "rejected", actor: "hr_admin", gate: 2, decision: "reject" },
  { from: "offer_drafted", to: "offer_sent", actor: "hr_admin", gate: 3, decision: "approve" },
  { from: "offer_drafted", to: "rejected", actor: "hr_admin", gate: 3, decision: "reject" },
  { from: "offer_sent", to: "onboarding", actor: "candidate" },
  { from: "offer_sent", to: "offer_declined", actor: "candidate" },
  { from: "onboarding", to: "joined", actor: "hr_admin" },
  ...STAGES.filter(isOpen).map((from): Move => ({ from, to: "withdrawn", actor: "candidate" })),
];

export const canMove = (from: Stage, to: Stage, actor: Actor) =>
  MOVES.some((m) => m.from === from && m.to === to && m.actor === actor);

/** Why the database refused something, in words for the person who asked. */
export const REASONS: Record<string, string> = {
  not_found: "We could not find that.",
  not_allowed: "That step is not allowed from here.",
  sign_in: "Please sign in first.",
  job_closed: "This job is no longer open.",
  staff_account: "Staff accounts cannot apply for jobs. Use a personal account.",
  already_applied: "You have already applied for this job.",
  no_consent: "We need your consent first.",
  no_cv: "There is no CV yet.",
  not_screened: "The screening has not finished.",
  interview_not_finished: "The interview has not finished.",
  human_interview_not_requested: "The candidate has not asked for a human interview.",
  notes_needed: "Write a few words about the interview first.",
  no_letter: "Draft the letter first.",
  checklist_incomplete: "Some checklist items are not finished.",
  link_used: "This interview link can no longer be used. Please ask HR for a new one.",
  interview_over: "This interview has ended.",
  time_up: "The 20 minutes are up.",
  bad_length: "Please write an answer of up to 4,000 characters.",
  no_open_question: "Please wait for the next question.",
  already_completed: "This interview is already complete.",
  wrong_stage: "That is not possible at this stage.",
  no_file: "Please choose a file first.",
  last4_needed: "Enter the last 4 characters of the number.",
  form_needed: "Please fill in the form.",
  closed: "This item is already finished.",
  nothing_to_review: "There is nothing to check yet.",
};
export const explain = (reason?: string | null) => REASONS[reason ?? ""] ?? "Something went wrong. Please try again.";
