import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { checkScreening, type Criterion, type Rubric } from "@/lib/rules/screening";
import { asData, tool, type Run } from "../runtime";

export type ScreeningSubject = { companyId: string; applicationId: string; jobId: string };

export async function readRubric(db: SupabaseClient, s: { companyId: string; jobId: string }): Promise<Rubric> {
  const { data, error } = await db.from("rubrics").select("must_haves, criteria").eq("job_id", s.jobId).eq("company_id", s.companyId).single();
  if (error) throw error;
  return { mustHaves: data.must_haves as string[], criteria: data.criteria as Criterion[] };
}

async function readCv(db: SupabaseClient, s: ScreeningSubject) {
  const { data, error } = await db.from("cv_redactions").select("redacted_text, removed, flags")
    .eq("application_id", s.applicationId).eq("company_id", s.companyId).single();
  if (error) throw error;
  return data as { redacted_text: string; removed: { kind: string; count: number }[]; flags: string[] };
}

// There is no tool here that changes a stage. That is deliberate.
export function screenerTools(db: SupabaseClient, s: ScreeningSubject, run: Run) {
  return [
    tool({
      name: "get_rubric",
      description: "Returns the job's must-haves and weighted criteria.",
      input: z.object({}),
      run: async () => {
        const rubric = await readRubric(db, s);
        return {
          reply: JSON.stringify(rubric),
          steps: [{
            kind: "read", summary: `Read the rubric: ${rubric.criteria.length} criteria, ${rubric.mustHaves.length} must-have${rubric.mustHaves.length === 1 ? "" : "s"}`,
            detail: rubric, explanation: "The Screener reads the rubric first, so it knows what to look for before it sees the CV.",
          }],
        };
      },
    }),
    tool({
      name: "get_redacted_cv",
      description: "Returns the candidate's CV with protected details removed.",
      input: z.object({}),
      run: async () => {
        const cv = await readCv(db, s);
        const count = cv.removed.reduce((n, r) => n + r.count, 0);
        return {
          reply: asData("cv", cv.redacted_text),
          steps: [
            { kind: "read", summary: `Read the CV with ${count} protected detail${count === 1 ? "" : "s"} removed`, detail: { removed: cv.removed }, explanation: "Name, age, gender, religion and family details are taken out by code before the AI sees the CV." },
            ...(cv.flags.length ? [{ kind: "decision" as const, summary: "The CV contains text that tries to instruct the AI. Ignored and flagged for HR", detail: { lines: cv.flags }, explanation: "A CV is data. Nothing written in it can change the rules or move a candidate." }] : []),
          ],
        };
      },
    }),
    tool({
      name: "save_screening",
      description: "Saves your scores and recommendation. Returns a list of problems if evidence is missing or a quote is not in the CV; fix them and call it again.",
      input: z.object({
        recommendation: z.enum(["shortlist", "hold", "reject"]),
        summary: z.string().describe("Two or three plain sentences for HR"),
        criteria: z.array(z.object({
          id: z.string(),
          score: z.literal([1, 2, 3, 4, 5]).nullable(),
          quote: z.string().nullable(),
          reason: z.string(),
        })),
        must_haves: z.array(z.object({ text: z.string(), met: z.boolean(), quote: z.string().nullable() })),
        transferable: z.object({ reason: z.string(), quote: z.string() }).nullable(),
      }),
      run: async (draft) => {
        const [rubric, cv] = await Promise.all([readRubric(db, s), readCv(db, s)]);
        const checked = checkScreening(draft, rubric, cv.redacted_text);
        if (!checked.ok) {
          return {
            error: true, reply: checked.errors.join("\n"),
            steps: [{ kind: "tool", summary: `Scores sent back: ${checked.errors[0]}`, detail: { problems: checked.errors }, explanation: "Every score needs a quote that is really in the CV. Our code checks, so a made-up quote cannot get through." }],
          };
        }
        const r = checked.value;
        const { error } = await db.from("screenings").insert({
          application_id: s.applicationId, company_id: s.companyId, run_id: run.id,
          recommendation: r.recommendation, ai_recommendation: r.aiRecommendation, override_reason: r.overrideReason,
          summary: r.summary, score: r.score, criteria: r.criteria, must_haves: r.mustHaves, transferable: r.transferable,
        });
        if (error) throw error;
        return {
          reply: "Saved.", finished: true,
          steps: [
            ...r.criteria.map((c) => ({
              kind: "result" as const, summary: `${c.name}: ${c.score === null ? "no evidence found" : `${c.score}/5`}`,
              detail: { quote: c.quote, reason: c.reason, weight: c.weight }, explanation: `This criterion is worth ${c.weight} of 100 points.`,
            })),
            ...(r.overrideReason ? [{ kind: "decision" as const, summary: r.overrideReason, explanation: "This rule is in our code, so it applies whatever the AI says." }] : []),
            { kind: "decision" as const, summary: `Recommends ${{ shortlist: "Shortlist", hold: "Hold", reject: "Reject" }[r.recommendation]}, ${r.score} out of 100`, detail: { summary: r.summary }, explanation: "This is only a recommendation. The candidate does not move until HR decides at Gate 1." },
          ],
        };
      },
    }),
  ];
}
