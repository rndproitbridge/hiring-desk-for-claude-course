import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agentClient } from "@/lib/supabase/agent";
import type { Model } from "./model";
import type { AgentName } from "./runtime";
import { getModel, NO_KEY } from "./setup";

type Context = { db: SupabaseClient; model: Model; teaching: boolean; onOpen: () => void };
export const STUCK_AFTER_MS = 10 * 60_000; // a run this old was cut off, for example by a restart

/**
 * Starts an agent in the background, so the page can show its steps as they happen.
 * Returns a message if it could not start. The caller must already have checked the user.
 */
export async function startAgent(
  o: { agent: AgentName; companyId: string; jobId?: string; applicationId?: string },
  work: (context: Context) => Promise<unknown>,
  { alongside = false } = {}, // the Interviewer keeps one run open for the whole interview
): Promise<string | null> {
  const model = await getModel();
  if (!model) return NO_KEY;
  const db = await agentClient(o.companyId);
  const { data: company } = await db.from("companies").select("teaching_mode").eq("id", o.companyId).single();
  const running = alongside ? { count: 0 } : await db.from("agent_runs").select("id", { count: "exact", head: true })
    .eq("agent", o.agent).eq("status", "running").eq(o.jobId ? "job_id" : "application_id", (o.jobId ?? o.applicationId)!)
    .gt("started_at", new Date(Date.now() - STUCK_AFTER_MS).toISOString());
  if (running.count) return "This agent is already working. Give it a moment.";
  // Wait until the run is recorded, so the next page shows the agent working. after() keeps it going from there.
  await new Promise<void>((onOpen) => {
    const job = work({ db, model, teaching: !!company?.teaching_mode, onOpen }).catch((e) => console.error(`${o.agent} crashed:`, e));
    after(job.then(() => onOpen()));
  });
  return null;
}
