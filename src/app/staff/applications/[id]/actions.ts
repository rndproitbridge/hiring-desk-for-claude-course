"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { finishInterview, planInterview } from "@/agents/interviewer";
import { writeOffer } from "@/agents/offer_writer";
import { screenApplication } from "@/agents/screener";
import { startAgent } from "@/agents/start";
import type { ActionState } from "@/components/action-form";
import { requireStaff, type Staff } from "@/lib/auth";
import { loadApplication } from "@/lib/data/application";
import { newInterviewLink } from "@/lib/interview-link";
import { checkLetter, type OfferFacts } from "@/lib/rules/offer";
import { explain, type Stage } from "@/lib/rules/stages";
import { userClient } from "@/lib/supabase/server";

const done = (id: string) => revalidatePath(`/staff/applications/${id}`);
const missing: ActionState = { error: explain("not_found") };

/** Asks the database to move someone. It checks the role, the stage and the rules, and writes the log. */
async function move(id: string, to: Stage, note: string): Promise<string | null> {
  const { data, error } = await (await userClient()).rpc("move_application", { p_application: id, p_to: to, p_note: note });
  return error ? explain() : data.ok ? null : explain(data.reason);
}

export async function screenNow(id: string): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const found = await loadApplication(me, id);
  if (!found) return missing;
  const { job_id: jobId, stage, cv_path } = found.application;
  if (stage !== "applied" || !cv_path) return { error: explain(cv_path ? "wrong_stage" : "no_cv") };
  const companyId = me.company.id;
  const problem = await startAgent({ agent: "screener", companyId, applicationId: id }, async (c) => {
    if (!found.application.screenings) return screenApplication({ ...c, companyId, applicationId: id, jobId });
    // It was screened, but stopped before the move. Finish the job without asking Claude again.
    await c.db.rpc("move_application", { p_application: id, p_to: "screened" });
  });
  done(id);
  return problem ? { error: problem } : { message: "Screening started." };
}

/** Gates 1 and 2, and "no" at Gate 3. The note goes into the permanent log. */
export async function decide(id: string, gate: 1 | 2 | 3, _: ActionState, form: FormData): Promise<ActionState> {
  await requireStaff("hr_admin");
  const note = String(form.get("note") ?? "").trim();
  const yes = form.get("decision") === "approve";
  if (!yes && note.length < 5) return { error: "Write a short reason. The candidate may ask for it, and it goes in the audit log." };
  if (yes && gate === 3) return { error: explain() }; // sendOffer does this, because the letter needs checking
  const refused = await move(id, !yes ? "rejected" : gate === 1 ? "interview_invited" : "offer_drafted", note);
  done(id);
  return refused ? { error: refused } : { message: "Recorded." };
}

/** The first link, or a new one for a lost link, a technical problem or a second chance. The old link stops working. */
export async function createLink(id: string): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const link = await newInterviewLink();
  const { data, error } = await (await userClient()).rpc("issue_interview", { p_application: id, p_token_hash: link.hash });
  if (error || !data.ok) return { error: explain(data?.reason) };
  const problem = await startPlanning(me, id, data.interview_id);
  done(id);
  return { link: link.url, message: "Send this link to the candidate.", ...(problem && { error: problem }) };
}

async function startPlanning(me: Staff, id: string, interviewId: string) {
  const jobId = (await loadApplication(me, id))!.application.job_id;
  const companyId = me.company.id;
  return startAgent({ agent: "interviewer", companyId, applicationId: id }, (c) => planInterview({ ...c, companyId, applicationId: id, jobId, interviewId }), { alongside: true });
}

export async function prepareQuestions(id: string): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const found = await loadApplication(me, id);
  if (!found?.interview || found.interview.interview_plans) return missing;
  const problem = await startPlanning(me, id, found.interview.id);
  done(id);
  return problem ? { error: problem } : { message: "Preparing the questions." };
}

/** When the candidate closed the page and time ran out, or scoring failed halfway. */
export async function scoreInterview(id: string): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const found = await loadApplication(me, id);
  const interview = found?.interview;
  if (!found || !interview) return missing;
  const over = interview.status === "completed" || (interview.status === "in_progress" && +new Date(interview.deadline!) < Date.now());
  if (!over || found.application.stage !== "interview_invited") return { error: "The candidate still has time left." };
  const companyId = me.company.id;
  const problem = await startAgent({ agent: "interviewer", companyId, applicationId: id }, (c) =>
    finishInterview({ ...c, companyId, applicationId: id, jobId: found.application.job_id, interviewId: interview.id }), { alongside: true });
  done(id);
  return problem ? { error: problem } : { message: "Scoring the answers." };
}

/** The candidate asked for a person. HR talks to them, then writes down what was said. */
export async function saveHumanInterview(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireStaff("hr_admin");
  const refused = await move(id, "interviewed", String(form.get("notes") ?? ""));
  done(id);
  return refused ? { error: refused } : { message: "Saved." };
}

const Figures = z.object({
  salary: z.coerce.number("Enter the yearly salary.").int().min(1000, "Enter the yearly salary in full, for example 620000.").max(1_000_000_000),
  joining: z.iso.date("Choose a joining date."),
});
const factsFor = (me: Staff, a: { candidates: { full_name: string }; jobs: { title: string } }, o: { annual_salary: number; currency: string; joining_date: string }): OfferFacts =>
  ({ candidate: a.candidates.full_name, jobTitle: a.jobs.title, company: me.company.name, annualSalary: o.annual_salary, currency: o.currency, joiningDate: o.joining_date });

/** Saves HR's figures, then asks the Offer Writer for a letter around them. */
export async function draftOffer(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const input = Figures.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0].message };
  if (input.data.joining <= new Date().toISOString().slice(0, 10)) return { error: "The joining date must be in the future." };
  const found = await loadApplication(me, id);
  if (!found) return missing;
  const figures = { annual_salary: input.data.salary, joining_date: input.data.joining };
  const offers = (await userClient()).from("offers");
  const { error } = found.application.offers
    ? await offers.update(figures).eq("application_id", id)
    : await offers.insert({ application_id: id, company_id: me.company.id, ...figures });
  if (error) return { error: explain("wrong_stage") };
  const { data: company } = await (await userClient()).from("companies").select("about").eq("id", me.company.id).single();
  const companyId = me.company.id, facts = factsFor(me, found.application, { ...figures, currency: "INR" });
  const problem = await startAgent({ agent: "offer_writer", companyId, applicationId: id }, (c) => writeOffer({ ...c, companyId, applicationId: id, facts, about: company?.about ?? "" }));
  done(id);
  return problem ? { error: `Figures saved. ${problem} You can also write the letter yourself.` } : { message: "Figures saved." };
}

/** Gate 3. Saves the letter as HR sees it, checks the figures once more, then sends. */
export async function sendOffer(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const letter = String(form.get("letter") ?? "").trim();
  const found = await loadApplication(me, id);
  if (!found?.application.offers) return missing;
  const { data, error } = await (await userClient()).from("offers").update({ letter_text: letter }).eq("application_id", id).select("application_id");
  if (error || !data.length) return { error: explain("wrong_stage") };
  if (form.get("intent") !== "send") { done(id); return { message: "Letter saved." }; }
  const problems = checkLetter(letter, factsFor(me, found.application, found.application.offers));
  if (problems.length) return { error: problems.join(" ") };
  const refused = await move(id, "offer_sent", "");
  done(id);
  return refused ? { error: refused } : { message: "Sent." };
}
