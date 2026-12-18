"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { writeJob } from "@/agents/jd_writer";
import { startAgent } from "@/agents/start";
import type { ActionState } from "@/components/action-form";
import { requireStaff, type Staff } from "@/lib/auth";
import { checkJobDraft } from "@/lib/rules/jd";
import { userClient } from "@/lib/supabase/server";

const NewJob = z.object({ title: z.string().trim().min(2).max(120), notes: z.string().trim().min(20, "Write at least a sentence or two of notes.").max(5000), manager: z.string() });

export async function createJob(_: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const input = NewJob.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0].message };
  const { title, notes, manager } = input.data;
  const db = await userClient();
  const { data: job, error } = await db.from("jobs").insert({ company_id: me.company.id, title, hiring_manager_id: manager || null }).select("id").single();
  if (error) return { error: "Could not create the job." };
  await db.from("job_notes").insert({ job_id: job.id, company_id: me.company.id, notes });
  await draft(me, job.id, title, notes); // if it cannot start, the job page says why and offers a retry
  redirect(`/staff/jobs/${job.id}`);
}

export async function redraftJob(jobId: string): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const { data: job } = await (await userClient()).from("jobs").select("title, status, job_notes(notes)").eq("id", jobId).eq("company_id", me.company.id).maybeSingle();
  if (job?.status !== "draft") return { error: "Only a draft can be rewritten." };
  const problem = await draft(me, jobId, job.title, (job.job_notes as unknown as { notes: string } | null)?.notes ?? "");
  revalidatePath(`/staff/jobs/${jobId}`);
  return problem ? { error: problem } : undefined;
}

const draft = (me: Staff, jobId: string, title: string, notes: string) =>
  startAgent({ agent: "jd_writer", companyId: me.company.id, jobId }, (c) => writeJob({ ...c, companyId: me.company.id, jobId, title, notes }));

/** Saves HR's edits. The same fairness check that the AI must pass applies to people too. */
export async function saveJob(jobId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const publish = form.get("intent") === "publish";
  const names = form.getAll("criterion").map(String), about = form.getAll("description").map(String), weights = form.getAll("weight").map(Number);
  const checked = checkJobDraft({
    title: String(form.get("title")), location: String(form.get("location")), jd_text: String(form.get("jd_text")),
    must_haves: String(form.get("must_haves")).split("\n").map((s) => s.trim()).filter(Boolean),
    criteria: names.map((name, i) => ({ name: name.trim(), description: about[i], weight: weights[i] })).filter((c) => c.name),
  });
  if (!checked.ok) return { error: checked.errors.join(" ") };
  const job = checked.value;
  const db = await userClient();
  const rubric = await db.from("rubrics").upsert({ job_id: jobId, company_id: me.company.id, must_haves: job.must_haves, criteria: job.criteria });
  if (rubric.error) return { error: "This job is already published, so its rubric is fixed." };
  const { data, error } = await db.from("jobs").update({ title: job.title, location: job.location, jd_text: job.jd_text, ...(publish && { status: "open" }) })
    .eq("id", jobId).eq("company_id", me.company.id).select("id");
  if (error || !data.length) return { error: "Could not save this job." };
  revalidatePath(`/staff/jobs/${jobId}`);
  return { message: publish ? "Published. The job page is live." : "Saved." };
}

export async function setJobOpen(jobId: string, open: boolean) {
  const me = await requireStaff("hr_admin");
  await (await userClient()).from("jobs").update({ status: open ? "open" : "closed" }).eq("id", jobId).eq("company_id", me.company.id);
  revalidatePath(`/staff/jobs/${jobId}`);
}
