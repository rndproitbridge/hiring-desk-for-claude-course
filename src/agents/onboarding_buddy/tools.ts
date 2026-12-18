import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { asData, tool } from "../runtime";

export const ASK_HR = "I don't have that in the handbook. Please ask HR.";
type Section = { id: string; title: string; body: string };

export function buddyTools(db: SupabaseClient, ids: { companyId: string; applicationId: string }) {
  const seen = new Map<string, Section>(); // what it has really read while answering this question
  let sawChecklist = false;
  return [
    tool({
      name: "search_handbook",
      description: "Searches the company handbook. Returns up to 4 sections, or nothing.",
      input: z.object({ query: z.string() }),
      run: async ({ query }) => {
        const { data, error } = await db.rpc("search_handbook", { p_company: ids.companyId, p_query: query });
        if (error) throw error;
        const found = data as Section[];
        for (const s of found) seen.set(s.id, s);
        return {
          reply: found.length ? found.map((s) => `Section id ${s.id}: ${s.title}\n${asData("section", s.body)}`).join("\n\n") : "Nothing found.",
          steps: [{ kind: "read", summary: `Searched the handbook for "${query}": ${found.map((s) => s.title).join(", ") || "nothing found"}`, explanation: "The Buddy may answer only from this company's handbook." }],
        };
      },
    }),
    tool({
      name: "get_checklist",
      description: "Returns this person's onboarding checklist and what is still to do.",
      input: z.object({}),
      run: async () => {
        // Titles and status only. Never the documents or their numbers.
        const { data, error } = await db.from("onboarding_items").select("id, kind, title, help, status").eq("application_id", ids.applicationId).order("position");
        if (error) throw error;
        sawChecklist = true;
        return { reply: JSON.stringify(data), steps: [{ kind: "read", summary: `Read the checklist: ${data.filter((i) => i.status === "done").length} of ${data.length} done`, explanation: "It sees titles and status, never the documents themselves." }] };
      },
    }),
    tool({
      name: "mark_item",
      description: "Marks a 'task' item as done. Refused for documents, forms and signatures.",
      input: z.object({ item_id: z.string() }),
      run: async ({ item_id }) => {
        const item = z.uuid().safeParse(item_id).success
          ? (await db.from("onboarding_items").select("title").eq("id", item_id).eq("application_id", ids.applicationId).maybeSingle()).data : null;
        if (!item) return { error: true, reply: "That item is not on this person's checklist." };
        const { data, error } = await db.rpc("buddy_mark_item", { p_item: item_id });
        if (error) throw error;
        return data.ok
          ? { reply: "Done.", steps: [{ kind: "tool", summary: `Ticked off "${item.title}"`, explanation: "The Buddy can tick simple tasks only." }] }
          : { error: true, reply: "Only tasks can be marked by you. Ask the person to do this one on their page.", steps: [{ kind: "tool", summary: `Refused: cannot tick "${item.title}"`, explanation: "Documents, forms and signatures always need a person." }] };
      },
    }),
    tool({
      name: "save_reply",
      description: "Sends your answer to the new joiner.",
      input: z.object({
        source: z.enum(["handbook", "checklist", "not_found"]),
        answer: z.string(),
        section_ids: z.array(z.string()).describe("Handbook sections used, or an empty list"),
      }),
      run: async ({ source, answer, section_ids }) => {
        const cited = [...new Set(section_ids)].map((id) => seen.get(id)).filter((s) => !!s);
        if (source === "handbook" && !cited.length) return { error: true, reply: "List the id of a section that search_handbook returned, or set source to not_found." };
        if (source === "checklist" && !sawChecklist) return { error: true, reply: "Call get_checklist first." };
        const text = source === "not_found" ? ASK_HR : answer.trim().slice(0, 3000);
        if (!text) return { error: true, reply: "The answer is empty." };
        const { error } = await db.from("buddy_messages").insert({
          company_id: ids.companyId, application_id: ids.applicationId, role: "assistant", content: text,
          citations: source === "handbook" ? cited.map((s) => ({ id: s.id, title: s.title })) : [],
        });
        if (error) throw error;
        return {
          reply: "Sent.", finished: true,
          steps: [{
            kind: "decision", summary: source === "handbook" ? `Answered from: ${cited.map((s) => s.title).join(", ")}` : source === "checklist" ? "Answered from the checklist" : "Not in the handbook, so it said to ask HR",
            explanation: source === "not_found" ? "Saying \"ask HR\" is the right answer when the handbook has nothing on it." : "Every answer shows where it came from.",
          }],
        };
      },
    }),
  ];
}
