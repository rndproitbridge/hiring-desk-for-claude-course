import "server-only";
import type { Turn } from "@/lib/rules/interview";
import type { Recommendation, ScoredCriterion } from "@/lib/rules/screening";
import type { Stage } from "@/lib/rules/stages";
import type { Staff } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";

export type InterviewScore = { criterion_id: string; criterion_name: string; weight: number; score: number | null; quote: string | null; reason: string };
export type Interview = {
  id: string; status: "invited" | "in_progress" | "completed" | "human_requested" | "replaced"; created_at: string; deadline: string | null;
  interview_plans: { questions: { criterion_id: string; question: string }[]; human_notes: string | null } | null;
  interview_turns: (Turn & { id: string })[]; interview_scores: InterviewScore[];
};
export type Offer = { annual_salary: number; currency: string; joining_date: string; letter_text: string; status: "draft" | "sent" | "accepted" | "declined" };
export type ApplicationView = {
  id: string; stage: Stage; consent: boolean; cv_path: string | null; created_at: string; job_id: string;
  candidates: { full_name: string; email: string; phone: string };
  jobs: { title: string };
  cv_redactions: { redacted_text: string; removed: { kind: string; count: number }[]; flags: string[] } | null;
  screenings: {
    recommendation: Recommendation; ai_recommendation: Recommendation; override_reason: string | null; summary: string; score: number;
    criteria: ScoredCriterion[]; must_haves: { text: string; met: boolean; quote: string | null }[]; transferable: { reason: string; quote: string } | null;
  } | null;
  offers: Offer | null;
  ml_scores: { score: number; model_version: string } | null;
  decisions: { gate: number; decision: "approve" | "reject"; note: string | null; created_at: string; members: { full_name: string } }[];
  interviews: Interview[];
};

/** Everything one page needs. RLS leaves out what this person may not see, such as offers for a hiring manager. */
export async function loadApplication(me: Staff, id: string) {
  const db = await userClient();
  const { data, error } = await db.from("applications").select(`
    id, stage, consent, cv_path, created_at, job_id,
    candidates(full_name, email, phone), jobs(title),
    cv_redactions(redacted_text, removed, flags),
    screenings(recommendation, ai_recommendation, override_reason, summary, score, criteria, must_haves, transferable),
    offers(annual_salary, currency, joining_date, letter_text, status), ml_scores(score, model_version),
    decisions(gate, decision, note, created_at, members(full_name)),
    interviews(id, status, created_at, deadline, interview_plans(questions, human_notes),
      interview_turns(id, turn_no, speaker, question_no, is_follow_up, content), interview_scores(*))
  `).eq("id", id).eq("company_id", me.company.id)
    .order("turn_no", { referencedTable: "interviews.interview_turns" })
    .order("criterion_id", { referencedTable: "interviews.interview_scores" })
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const application = data as unknown as ApplicationView;
  const interview = application.interviews.find((i) => i.status !== "replaced") ?? null;
  return { application, interview };
}

export async function cvLink(path: string | null) {
  if (!path) return null;
  const { data } = await (await userClient()).storage.from("cvs").createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}
