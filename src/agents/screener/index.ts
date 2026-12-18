import type { SupabaseClient } from "@supabase/supabase-js";
import type { Model } from "../model";
import { AgentError, Run, runLoop } from "../runtime";
import { loadPrompt } from "../setup";
import { screenerTools, type ScreeningSubject } from "./tools";

export async function screenApplication(o: ScreeningSubject & { db: SupabaseClient; model: Model; teaching?: boolean; onOpen?: () => void }) {
  const run = await Run.open(o.db, { ...o, jobId: undefined, agent: "screener" });
  try {
    await runLoop({
      agent: "screener", run, model: o.model, system: await loadPrompt("screener"),
      prompt: "Screen this candidate. Start with get_rubric.",
      tools: screenerTools(o.db, o, run),
    });
    // Our code makes this move, not the AI, and only after a valid screening is saved.
    const { data, error } = await o.db.rpc("move_application", { p_application: o.applicationId, p_to: "screened" });
    if (error || !data?.ok) throw new AgentError("The screening was saved, but the candidate could not be moved to Screened.", { cause: error ?? data });
    await run.done();
    return { ok: true as const, runId: run.id };
  } catch (error) {
    await run.fail(error);
    return { ok: false as const, runId: run.id };
  }
}
