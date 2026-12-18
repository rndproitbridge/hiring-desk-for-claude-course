import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { findQuote } from "@/lib/rules/evidence";
import { checkPlan, isUnfairQuestion, type Turn } from "@/lib/rules/interview";
import type { Criterion } from "@/lib/rules/screening";
import { tool, type Run } from "../runtime";

type Ids = { companyId: string; interviewId: string };

export const savePlanTool = (db: SupabaseClient, ids: Ids, criteria: Criterion[]) =>
  tool({
    name: "save_interview_plan",
    description: "Saves the interview questions. Returns a list of problems if the plan breaks a rule; fix them and call it again.",
    input: z.object({ questions: z.array(z.object({ criterion_id: z.string(), question: z.string() })) }),
    run: async ({ questions }) => {
      const plan = checkPlan(questions, criteria);
      if (!plan.ok) return { error: true, reply: plan.errors.join("\n"), steps: [{ kind: "tool", summary: `Questions sent back: ${plan.errors[0]}`, detail: { problems: plan.errors }, explanation: "Our code checks that every criterion is covered and that nothing personal is asked." }] };
      const { error } = await db.from("interview_plans").insert({ interview_id: ids.interviewId, company_id: ids.companyId, questions: plan.value });
      if (error) throw error;
      return {
        reply: "Saved.", finished: true,
        steps: [{ kind: "result", summary: `Wrote ${plan.value.length} questions covering all ${criteria.length} criteria`, detail: { questions: plan.value }, explanation: "Every candidate is asked about the same criteria. The candidate cannot see the questions in advance." }],
      };
    },
  });

/** Claude's only choice during the interview: follow up, or move on. */
export const followUpTool = (decide: (followUp: string | null) => void) =>
  tool({
    name: "save_turn",
    description: "Says whether to ask one follow-up question about the last answer.",
    input: z.object({ follow_up: z.string().nullable().describe("The follow-up question, or null to move on") }),
    run: async ({ follow_up }) => {
      const text = follow_up?.trim() || null;
      if (text && (isUnfairQuestion(text) || text.length > 400)) return { error: true, reply: "That follow-up is too long or asks about something personal. Ask about the work, or use null." };
      decide(text);
      return { reply: "Saved.", finished: true };
    },
  });

export const saveScoreTool = (db: SupabaseClient, ids: Ids, criterion: Criterion, turns: Turn[], run: Run) =>
  tool({
    name: "save_scores",
    description: "Saves the score for this criterion. Returns a problem if the quote is not in the candidate's answers; fix it and call it again.",
    input: z.object({ score: z.literal([1, 2, 3, 4, 5]).nullable(), quote: z.string().nullable(), reason: z.string() }),
    run: async ({ score, quote, reason }) => {
      let found: string | null = null;
      if (score !== null) {
        for (const t of turns) if (t.speaker === "candidate") found ??= findQuote(t.content, quote);
        if (!found) {
          return { error: true, reply: "That quote is not in the candidate's answers. Copy their exact words from one answer, or use score null and quote null.", steps: [{ kind: "tool", summary: `Score sent back for ${criterion.name}: the quote is not in the answers`, explanation: "A score without the candidate's own words as evidence is not allowed." }] };
        }
      }
      await saveScore(db, ids, criterion, { score, quote: found, reason });
      await run.step({
        kind: "result", summary: `${criterion.name}: ${score === null ? "no evidence found" : `${score}/5`}`, detail: { quote: found, reason },
        explanation: `Scored only on what the candidate said. This criterion is worth ${criterion.weight} of 100 points.`,
      });
      return { reply: "Saved.", finished: true };
    },
  });

export async function saveScore(db: SupabaseClient, ids: Ids, c: Criterion, s: { score: number | null; quote: string | null; reason: string }) {
  const { error } = await db.from("interview_scores").insert({
    interview_id: ids.interviewId, company_id: ids.companyId, criterion_id: c.id, criterion_name: c.name, weight: c.weight, ...s,
  });
  if (error && error.code !== "23505") throw error; // 23505: already scored by another request
}
