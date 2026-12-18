"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { closeOpenRun, continueInterview, finishInterview, type InterviewContext } from "@/agents/interviewer";
import { getModel } from "@/agents/setup";
import type { ActionState } from "@/components/action-form";
import { requireCandidate } from "@/lib/auth";
import { hashToken } from "@/lib/interview-link";
import { explain } from "@/lib/rules/stages";
import { agentClient } from "@/lib/supabase/agent";
import { userClient } from "@/lib/supabase/server";

/** The link and the account must both be right. RLS hides other people's interviews. */
async function open(token: string) {
  await requireCandidate(`/i/${token}`);
  const db = await userClient();
  const { data } = await db.from("interviews").select("id, company_id, application_id, deadline, applications(job_id)").eq("token_hash", hashToken(token)).maybeSingle();
  if (!data) return null;
  const context: InterviewContext = {
    db: await agentClient(data.company_id), companyId: data.company_id, applicationId: data.application_id, interviewId: data.id,
    jobId: (data.applications as unknown as { job_id: string }).job_id,
    model: (await getModel()) ?? (async () => { throw new Error("No Claude API key"); }),
    teaching: false, // never slow a candidate down
  };
  return { db, context, deadline: data.deadline as string | null };
}

const LATER = "The interviewer did not answer. What you wrote is saved. Press Continue to try again.";

/** Asks the next question now. Scoring happens after the candidate has it. */
async function carryOn(token: string, c: InterviewContext): Promise<ActionState> {
  try {
    const rest = await continueInterview(c);
    if (rest) after(() => rest().catch((e) => console.error("Interview follow-on work failed:", e)));
  } catch (error) {
    console.error("Interview could not continue:", error);
    revalidatePath(`/i/${token}`);
    return { error: LATER };
  }
  revalidatePath(`/i/${token}`);
}

export async function start(token: string, _: ActionState, form: FormData): Promise<ActionState> {
  const i = await open(token);
  if (!i) return { error: explain("link_used") };
  // Do not start the clock before there is something to ask
  const { count } = await i.context.db.from("interview_plans").select("*", { count: "exact", head: true }).eq("interview_id", i.context.interviewId);
  if (!count) return { error: "The interviewer is still preparing. Please try again in a minute." };
  const { data, error } = await i.db.rpc("start_interview", { p_interview: i.context.interviewId, p_consent: form.get("consent") === "on" });
  if (error || !data.ok) return { error: explain(data?.reason) };
  return carryOn(token, i.context);
}

export async function answer(token: string, _: ActionState, form: FormData): Promise<ActionState> {
  const i = await open(token);
  if (!i) return { error: explain("link_used") };
  const { data, error } = await i.db.rpc("submit_interview_answer", { p_interview: i.context.interviewId, p_text: String(form.get("answer") ?? "") });
  if (error) return { error: explain() };
  if (data.reason === "time_up") { await timeUp(token); return; }
  if (!data.ok) return { error: explain(data.reason) };
  return carryOn(token, i.context);
}

/** After a lost connection or an error. Asking twice is safe: the database accepts one question at a time. */
export async function resume(token: string): Promise<ActionState> {
  const i = await open(token);
  return i ? carryOn(token, i.context) : { error: explain("link_used") };
}

export async function timeUp(token: string) {
  const i = await open(token);
  if (!i?.deadline || +new Date(i.deadline) > Date.now()) return;
  await i.context.db.rpc("finish_interview", { p_interview: i.context.interviewId });
  after(() => finishInterview(i.context));
  revalidatePath(`/i/${token}`);
}

export async function askForHuman(token: string): Promise<ActionState> {
  const i = await open(token);
  if (!i) return { error: explain("link_used") };
  const { data, error } = await i.db.rpc("request_human_interview", { p_interview: i.context.interviewId });
  if (error || !data.ok) return { error: explain(data?.reason) };
  await closeOpenRun(i.context, "The candidate asked for a person instead.");
  revalidatePath(`/i/${token}`);
}
