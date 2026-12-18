import type { SupabaseClient } from "@supabase/supabase-js";
import type { Model } from "../model";
import { asData, Run, runLoop } from "../runtime";
import { loadPrompt } from "../setup";
import { jdWriterTools, unfairNotes } from "./tools";

export async function writeJob(o: {
  db: SupabaseClient; model: Model; companyId: string; jobId: string; title: string; notes: string; teaching?: boolean; onOpen?: () => void;
}) {
  const run = await Run.open(o.db, { ...o, agent: "jd_writer" });
  try {
    await run.step({ kind: "read", summary: "Read HR's notes", detail: { notes: o.notes }, explanation: "The notes are the only source for what this job is. The AI must not invent pay or hours." });
    const unfair = unfairNotes(o.notes);
    if (unfair.length) {
      await run.step({ kind: "decision", summary: `Leaving out: ${unfair.join(", ")}`, explanation: "These would exclude people unfairly, so they cannot appear in a job post." });
    }
    await runLoop({
      agent: "jd_writer", run, model: o.model, system: await loadPrompt("jd_writer"),
      prompt: `Write the job post for "${o.title}".\n\n${asData("hr_notes", o.notes)}`,
      tools: jdWriterTools(o.db, o.companyId, o.jobId),
    });
    await run.done();
    return { ok: true as const, runId: run.id };
  } catch (error) {
    await run.fail(error);
    return { ok: false as const, runId: run.id };
  }
}
