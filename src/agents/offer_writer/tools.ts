import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { fillLetter, type OfferFacts } from "@/lib/rules/offer";
import { tool } from "../runtime";

export const offerTools = (db: SupabaseClient, applicationId: string, facts: OfferFacts, about: string) => [
  tool({
    name: "get_offer_context",
    description: "Returns the job title and what the company does.",
    input: z.object({}),
    run: async () => ({
      // No name and no salary: Claude writes around blanks and does not need them.
      reply: JSON.stringify({ job_title: facts.jobTitle, company: facts.company, about }),
      steps: [{ kind: "read", summary: "Read the job and company", explanation: "The AI is not given the salary or the candidate's name. Our code puts those in afterwards." }],
    }),
  }),
  tool({
    name: "save_offer_letter",
    description: "Saves the letter for HR to review. Returns a list of problems if a blank is missing or a number was written; fix them and call it again.",
    input: z.object({ letter: z.string() }),
    run: async ({ letter }) => {
      const filled = fillLetter(letter, facts);
      if (!filled.ok) return { error: true, reply: filled.errors.join("\n"), steps: [{ kind: "tool", summary: `Letter sent back: ${filled.errors[0]}`, detail: { problems: filled.errors }, explanation: "The AI may not write figures. This stops an offer from ever showing the wrong salary." }] };
      const { data, error } = await db.from("offers").update({ letter_text: filled.value }).eq("application_id", applicationId).eq("status", "draft").select("application_id");
      if (error) throw error;
      if (!data.length) return { error: true, reply: "This offer is no longer a draft." };
      return {
        reply: "Saved.", finished: true,
        steps: [
          { kind: "result", summary: "Filled in the name, salary and joining date from HR's form", explanation: "These come straight from what HR typed, not from the AI." },
          { kind: "decision", summary: "Letter ready for HR to check", explanation: "Nothing is sent until HR approves it at Gate 3." },
        ],
      };
    },
  }),
];
