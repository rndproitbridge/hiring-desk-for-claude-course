import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { checkJobDraft, findUnfairTerms } from "@/lib/rules/jd";
import { tool } from "../runtime";

// The client is the company's AI agent account, so RLS limits every query to that company.
export function jdWriterTools(db: SupabaseClient, companyId: string, jobId: string) {
  return [
    tool({
      name: "get_company_profile",
      description: "Returns the company's name and what it does.",
      input: z.object({}),
      run: async () => {
        const { data, error } = await db.from("companies").select("name, about").eq("id", companyId).single();
        if (error) throw error;
        return {
          reply: JSON.stringify(data),
          steps: [{
            kind: "read", summary: `Read the profile of ${data.name}`,
            explanation: "It reads about the company first, so the post sounds like them and not like a template.",
          }],
        };
      },
    }),
    tool({
      name: "save_job_draft",
      description: "Saves the job post and rubric as a draft for HR. Returns a list of problems if the draft breaks a rule; fix them and call it again.",
      input: z.object({
        title: z.string(),
        location: z.string().describe("City, or empty if not known"),
        jd_text: z.string(),
        must_haves: z.array(z.string()),
        criteria: z.array(z.object({
          name: z.string(), description: z.string().describe("What good evidence looks like"), weight: z.number().int(),
        })),
      }),
      run: async (draft) => {
        const checked = checkJobDraft(draft);
        if (!checked.ok) {
          return {
            error: true, reply: checked.errors.join("\n"),
            steps: [{
              kind: "tool", summary: `Draft sent back: ${checked.errors[0]}`, detail: { problems: checked.errors },
              explanation: "Our code checks every draft against the hiring rules. The AI has to fix it before it can save.",
            }],
          };
        }
        const job = checked.value;
        const saved = await db.from("jobs").update({ title: job.title.trim(), location: job.location.trim(), jd_text: job.jd_text.trim() })
          .eq("id", jobId).eq("company_id", companyId).eq("status", "draft").select("id");
        if (saved.error) throw saved.error;
        if (!saved.data.length) return { error: true, reply: "This job is no longer a draft, so it cannot be changed." };
        const rubric = await db.from("rubrics")
          .upsert({ job_id: jobId, company_id: companyId, must_haves: job.must_haves, criteria: job.criteria });
        if (rubric.error) throw rubric.error;
        return {
          reply: "Saved.", finished: true,
          steps: [
            { kind: "result", summary: `Wrote the rubric: ${job.criteria.map((c) => `${c.name} ${c.weight}%`).join(", ")}`, detail: { must_haves: job.must_haves, criteria: job.criteria }, explanation: "The weights add up to 100, so every candidate is scored on the same scale." },
            { kind: "result", summary: `Saved the draft for "${job.title}". HR can edit it now`, explanation: "It is only a draft. Nothing is public until HR publishes it." },
          ],
        };
      },
    }),
  ];
}

/** Told to HR up front, so it is clear why the draft leaves something out. */
export const unfairNotes = (notes: string) => findUnfairTerms(notes);
