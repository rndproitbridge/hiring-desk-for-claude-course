import type { SupabaseClient } from "@supabase/supabase-js";
import { nextStep, readyToScore, turnsFor, type PlannedQuestion, type Turn } from "@/lib/rules/interview";
import type { Criterion } from "@/lib/rules/screening";
import type { Model } from "../model";
import { AgentError, asData, Run, runLoop } from "../runtime";
import { readRubric } from "../screener/tools";
import { loadPrompt } from "../setup";
import { followUpTool, savePlanTool, saveScore, saveScoreTool } from "./tools";

export type InterviewContext = {
  db: SupabaseClient; model: Model; companyId: string; applicationId: string; jobId: string; interviewId: string; teaching?: boolean; onOpen?: () => void;
};

const openRun = (o: InterviewContext, resume: boolean) =>
  Run.open(o.db, { ...o, jobId: undefined, agent: "interviewer", resume });

/** An interview keeps its run open until the end. Close it when the link is replaced or a person takes over. */
export async function closeOpenRun(o: Pick<InterviewContext, "db" | "applicationId">, why: string) {
  await o.db.from("agent_runs").update({ status: "failed", error: why, finished_at: new Date().toISOString() })
    .eq("agent", "interviewer").eq("application_id", o.applicationId).eq("status", "running");
}

/** Before the interview: write the questions. */
export async function planInterview(o: InterviewContext) {
  await closeOpenRun(o, "HR created a new interview link.");
  const run = await openRun(o, false);
  try {
    const rubric = await readRubric(o.db, o);
    await run.step({ kind: "read", summary: `Read the rubric: ${rubric.criteria.length} criteria`, detail: rubric.criteria, explanation: "The questions come from the same rubric the CV was scored on." });
    await runLoop({
      agent: "interviewer", run, model: o.model, system: await loadPrompt("interviewer"),
      prompt: `Plan the interview questions for this rubric, then call save_interview_plan.\n\n${JSON.stringify(rubric.criteria)}`,
      tools: [savePlanTool(o.db, o, rubric.criteria)],
    });
    await run.done();
    return { ok: true as const };
  } catch (error) {
    await run.fail(error);
    return { ok: false as const };
  }
}

async function load(o: InterviewContext) {
  const [rubric, plan, turns] = await Promise.all([
    readRubric(o.db, o),
    o.db.from("interview_plans").select("questions").eq("interview_id", o.interviewId).maybeSingle(),
    o.db.from("interview_turns").select("turn_no, speaker, question_no, is_follow_up, content").eq("interview_id", o.interviewId).order("turn_no"),
  ]);
  if (plan.error || turns.error) throw plan.error ?? turns.error;
  return { criteria: rubric.criteria, plan: (plan.data?.questions ?? []) as PlannedQuestion[], turns: turns.data as Turn[] };
}

/**
 * Says the next thing to the candidate. Returns work to finish after they have their question:
 * scoring a finished criterion, or closing the interview.
 */
export async function continueInterview(o: InterviewContext): Promise<(() => Promise<unknown>) | null> {
  const { criteria, plan, turns } = await load(o);
  if (!plan.length) throw new AgentError("The interview questions are not ready yet.");
  const next = nextStep(turns, plan.length);
  // Close it straight away, so the candidate sees the end while the scoring carries on
  const end = async () => {
    await o.db.rpc("finish_interview", { p_interview: o.interviewId });
    return () => finishInterview(o);
  };
  if (next.do === "wait") return null;
  if (next.do === "finish") return end();

  const run = await openRun(o, true);
  const say = async (questionNo: number, followUp: boolean, text: string) => {
    const { data, error } = await o.db.rpc("save_ai_turn", { p_interview: o.interviewId, p_question_no: questionNo, p_follow_up: followUp, p_text: text });
    if (error) throw error;
    if (data.ok) {
      await run.step({
        kind: "tool", summary: followUp ? `Asked a follow-up to question ${questionNo}` : `Asked question ${questionNo} of ${plan.length}`, detail: { text },
        explanation: followUp ? "At most one follow-up per question, to let the candidate add what was missing." : "Our code decides the order, so every candidate gets a complete interview.",
      });
      return "asked";
    }
    return data.reason === "waiting_for_candidate" ? "already asked" : "over";
  };

  if (next.do === "ask" && next.questionNo === 1) {
    const said = await say(1, false, `Hello, and thank you for your time. I am HireDesk's AI interviewer. I will ask ${plan.length} questions about your work. Write as you would speak: spelling and grammar do not matter. A person will read your answers and make the decision.\n\n${plan[0].question}`);
    if (said === "asked") await run.step({ kind: "decision", summary: "Told the candidate they are talking to an AI", explanation: "The interview never hides that it is an AI. The candidate has already agreed to it." });
    return null;
  }

  let finished = next.questionNo - 1; // the question that has just been dealt with
  if (next.do === "consider") {
    const followUp = await decideFollowUp(o, run, plan, turns, next.questionNo);
    if (followUp) return (await say(next.questionNo, true, followUp)) === "over" ? end() : null;
    finished = next.questionNo;
  }
  if (finished >= plan.length) return end();
  const said = await say(finished + 1, false, `Thank you.\n\n${plan[finished].question}`);
  if (said === "over") return end();
  if (said === "already asked") return null;

  const criterion = criteria.find((c) => c.id === readyToScore(plan, finished));
  return criterion ? () => scoreCriterion(o, run, criterion, turnsFor(turns, plan, criterion.id)) : null;
}

/** If Claude cannot answer, the interview carries on without a follow-up. */
async function decideFollowUp(o: InterviewContext, run: Run, plan: PlannedQuestion[], turns: Turn[], questionNo: number) {
  let followUp: string | null = null;
  try {
    await runLoop({
      agent: "interviewer", run, model: o.model, system: await loadPrompt("interviewer"), effort: "low", maxTurns: 3,
      prompt: `Question ${questionNo} of ${plan.length}: ${plan[questionNo - 1].question}\n\n${asData("answer", turns.at(-1)!.content)}\n\nDecide whether one follow-up is needed, then call save_turn.`,
      tools: [followUpTool((text) => { followUp = text; })],
    });
  } catch (error) {
    console.error("Follow-up skipped:", error);
    await run.step({ kind: "decision", summary: "Skipped the follow-up because Claude did not answer", explanation: "A technical problem should not cost the candidate their interview." });
  }
  return followUp;
}

async function scoreCriterion(o: InterviewContext, run: Run, criterion: Criterion, turns: Turn[]) {
  if (!turns.some((t) => t.speaker === "candidate")) {
    return saveScore(o.db, o, criterion, { score: null, quote: null, reason: "The interview ended before this was covered." });
  }
  const talk = turns.map((t) => `${t.speaker === "ai" ? "Interviewer" : "Candidate"}: ${t.content}`).join("\n\n");
  await runLoop({
    agent: "interviewer", run, model: o.model, system: await loadPrompt("interviewer"), maxTurns: 5,
    prompt: `Score this one criterion, then call save_scores.\n\nCriterion: ${criterion.name}. ${criterion.description}\n\n${asData("transcript", talk)}`,
    tools: [saveScoreTool(o.db, o, criterion, turns, run)],
  });
}

/** Closes the interview, scores whatever is left, and moves the candidate to Interviewed. Safe to run again. */
export async function finishInterview(o: InterviewContext) {
  const run = await openRun(o, true);
  try {
    const closed = await o.db.rpc("finish_interview", { p_interview: o.interviewId });
    if (closed.error || !closed.data.ok) throw new AgentError("This interview could not be closed.", { cause: closed.error ?? closed.data });
    const { criteria, plan, turns } = await load(o);
    const { data: scored } = await o.db.from("interview_scores").select("criterion_id").eq("interview_id", o.interviewId);
    const missing = criteria.filter((c) => !scored?.some((s) => s.criterion_id === c.id));
    for (const c of missing) await scoreCriterion(o, run, c, turnsFor(turns, plan, c.id));
    const moved = await o.db.rpc("move_application", { p_application: o.applicationId, p_to: "interviewed" });
    if (moved.error || !moved.data.ok) throw new AgentError("The interview was scored, but the candidate could not be moved to Interviewed.", { cause: moved.error ?? moved.data });
    await run.step({ kind: "decision", summary: "Interview finished and scored. Waiting for HR", explanation: "The AI does not recommend hiring anyone. HR reads the transcript and decides at Gate 2." });
    await run.done();
    return { ok: true as const };
  } catch (error) {
    await run.fail(error);
    return { ok: false as const };
  }
}
