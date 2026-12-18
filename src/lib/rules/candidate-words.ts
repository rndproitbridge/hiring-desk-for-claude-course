import type { Stage } from "./stages";

/** What a candidate reads. Never shows a score, a recommendation or that a draft offer exists. */
export const CANDIDATE_STATUS: Record<Stage, { title: string; next: string }> = {
  applied: { title: "Application received", next: "We will look at your application soon." },
  screened: { title: "A person is reviewing your application", next: "An AI compared your CV with the job. Now a person at the company decides what happens next." },
  interview_invited: { title: "You are invited to an interview", next: "HR will send you a private link to a short text interview. It takes up to 20 minutes." },
  interviewed: { title: "A person is reviewing your interview", next: "HR is reading your answers." },
  offer_drafted: { title: "A person is reviewing your interview", next: "HR is reading your answers." },
  offer_sent: { title: "You have an offer", next: "Read the letter, then accept or decline." },
  onboarding: { title: "Welcome aboard", next: "Finish this checklist before your first day." },
  joined: { title: "You have joined", next: "Everything is done. Have a great first day." },
  rejected: { title: "Not selected this time", next: "Thank you for the time you put in. A person made this decision. You can ask HR for the reason." },
  offer_declined: { title: "You declined the offer", next: "Thank you for letting us know." },
  withdrawn: { title: "You withdrew", next: "We have stopped working on your application." },
};

/** The candidate's progress bar. A draft offer shows as "Interview", like the status words above. */
export const CANDIDATE_STEPS = ["Applied", "Review", "Interview", "Offer", "Joining", "Joined"] as const;
const STEP_OF: Partial<Record<Stage, number>> = {
  applied: 0, screened: 1, interview_invited: 2, interviewed: 2, offer_drafted: 2, offer_sent: 3, onboarding: 4, joined: 5,
};
/** Where this stage sits on the progress bar, or -1 for a closed application. */
export const candidateStep = (stage: Stage) => STEP_OF[stage] ?? -1;
