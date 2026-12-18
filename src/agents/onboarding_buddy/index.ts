import type { SupabaseClient } from "@supabase/supabase-js";
import type { Model } from "../model";
import { asData, Run, runLoop } from "../runtime";
import { loadPrompt } from "../setup";
import { buddyTools } from "./tools";

/** Answers the joiner's latest message, which has already been saved. */
export async function answerJoiner(o: { db: SupabaseClient; model: Model; companyId: string; applicationId: string; teaching?: boolean; onOpen?: () => void }) {
  const run = await Run.open(o.db, { ...o, agent: "onboarding_buddy" });
  try {
    const { data } = await o.db.from("buddy_messages").select("role, content").eq("application_id", o.applicationId).order("created_at", { ascending: false }).limit(9);
    const [question, ...earlier] = data ?? [];
    const history = earlier.reverse().map((m) => `${m.role === "user" ? "Joiner" : "You"}: ${m.content}`).join("\n");
    await runLoop({
      agent: "onboarding_buddy", run, model: o.model, system: await loadPrompt("onboarding_buddy"), effort: "low", maxTurns: 8,
      prompt: `${history ? `${asData("earlier_messages", history)}\n\n` : ""}${asData("question", question.content)}`,
      tools: buddyTools(o.db, o),
    });
    await run.done();
    return { ok: true as const, runId: run.id };
  } catch (error) {
    await run.fail(error);
    await o.db.from("buddy_messages").insert({ company_id: o.companyId, application_id: o.applicationId, role: "assistant", content: "Sorry, I could not answer just now. Please try again, or ask HR." });
    return { ok: false as const, runId: run.id };
  }
}
