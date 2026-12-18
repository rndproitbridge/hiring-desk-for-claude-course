import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { notFound } from "next/navigation";
import { getModel, NO_KEY } from "@/agents/setup";
import { ActionForm, Submit } from "@/components/action-form";
import { ActivityPanel, RUN_COLUMNS, type RunRow } from "@/components/activity-panel";
import { requireStaff } from "@/lib/auth";
import type { Criterion } from "@/lib/rules/screening";
import { userClient } from "@/lib/supabase/server";
import { redraftJob, saveJob, setJobOpen } from "../actions";

export const metadata = { title: "Job" };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireStaff();
  const db = await userClient();
  const { data: job } = await db.from("jobs").select("*, job_notes(notes), rubrics(must_haves, criteria, updated_at)").eq("id", id).eq("company_id", me.company.id).maybeSingle();
  if (!job) notFound();
  const { data } = await db.from("agent_runs").select(RUN_COLUMNS).eq("job_id", id).order("started_at", { ascending: false }).order("step_no", { referencedTable: "agent_steps" }).limit(3);
  const runs = (data ?? []) as unknown as RunRow[];
  const rubric = job.rubrics as { must_haves: string[]; criteria: Criterion[]; updated_at: string } | null;
  const hr = me.role === "hr_admin";
  const editable = hr && job.status === "draft";
  const working = runs[0]?.status === "running";
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem] xl:grid-cols-[1fr_24rem]">
      <div className="min-w-0">
        <Link href="/staff/jobs" className="mb-3 inline-block text-sm text-muted hover:text-ink">Jobs</Link>
        <div className="mb-7 flex flex-wrap items-center gap-3">
          <h1>{job.title}</h1>
          <span className={`chip capitalize ${job.status === "open" ? "bg-good-soft text-good" : "bg-paper text-muted"}`}>{job.status}</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {job.status === "open" && <Link href={`/careers/${id}`} className="btn btn-quiet"><ExternalLink className="size-4" aria-hidden />Public job page</Link>}
            {job.status === "open" && <Link href={`/staff/pipeline?job=${id}`} className="btn btn-quiet">Candidates</Link>}
            {hr && job.status !== "draft" && (
              <form action={setJobOpen.bind(null, id, job.status === "closed")}><Submit kind="quiet">{job.status === "open" ? "Close job" : "Reopen job"}</Submit></form>
            )}
          </div>
        </div>
        {editable && !rubric && !working && (
          <div className="mb-6 rounded-[10px] border border-line p-4">
            <p className="mb-3 text-sm">{(await getModel()) ? "No draft yet." : NO_KEY} You can also fill the form in yourself.</p>
            <ActionForm action={redraftJob.bind(null, id)}><Submit kind="ai" busy="Starting…">Draft with the JD Writer</Submit></ActionForm>
          </div>
        )}
        {editable && !working ? (
          // The key gives the form fresh values when the AI saves a new draft
          <ActionForm key={rubric?.updated_at ?? "new"} action={saveJob.bind(null, id)} className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Title<input name="title" defaultValue={job.title} required className="field mt-1 font-normal" /></label>
              <label className="text-sm font-medium">Location<input name="location" defaultValue={job.location} className="field mt-1 font-normal" /></label>
            </div>
            <label className="block text-sm font-medium">Job description<textarea name="jd_text" defaultValue={job.jd_text} required rows={14} className="field mt-1 font-normal" /></label>
            <label className="block text-sm font-medium">Must-haves, one per line<textarea name="must_haves" defaultValue={rubric?.must_haves.join("\n")} rows={3} className="field mt-1 font-normal" /></label>
            <fieldset className="section">
              <legend className="float-left mb-1 w-full text-sm font-medium">Scoring rubric</legend>
              <p className="mb-2 text-sm text-muted">3 to 6 criteria. The weights must add up to 100. The rubric is fixed once you publish, so everyone is scored the same way.</p>
              {Array.from({ length: 6 }, (_, i) => rubric?.criteria[i]).map((c, i) => (
                <div key={i} className="mb-2 grid grid-cols-[1fr_5rem] gap-2 sm:grid-cols-[12rem_1fr_5rem]">
                  <input name="criterion" aria-label={`Criterion ${i + 1}`} defaultValue={c?.name} placeholder={`Criterion ${i + 1}`} className="field" />
                  <input name="description" aria-label={`What good evidence for criterion ${i + 1} looks like`} defaultValue={c?.description} className="field max-sm:order-last max-sm:col-span-2" />
                  <input name="weight" aria-label={`Weight of criterion ${i + 1}`} type="number" min={0} max={100} defaultValue={c?.weight ?? ""} className="field tabular-nums" />
                </div>
              ))}
            </fieldset>
            <div className="sticky bottom-0 -mx-1 flex items-center gap-2 border-t border-line bg-card/95 px-1 py-4 backdrop-blur">
              <Submit kind="human" name="intent" value="publish" busy="Publishing…">Publish job</Submit>
              <Submit kind="quiet" name="intent" value="save" busy="Saving…">Save draft</Submit>
            </div>
          </ActionForm>
        ) : (
          <div>
            {job.jd_text ? <p className="max-w-prose leading-relaxed whitespace-pre-line">{job.jd_text}</p>
              : <p className="flex items-center gap-2.5 rounded-[10px] bg-ai-soft/70 px-4 py-3 text-sm text-ai"><span className="size-3 shrink-0 animate-spin rounded-full border-2 border-ai border-t-transparent" />The JD Writer is working on this. Watch its steps beside this page.</p>}
            {rubric && <Rubric {...rubric} />}
          </div>
        )}
      </div>
      <ActivityPanel runs={runs} teaching={me.company.teachingMode} filter={`job_id=eq.${id}`} empty="The JD Writer's steps appear here as it works." />
    </div>
  );
}

function Rubric({ must_haves, criteria }: { must_haves: string[]; criteria: Criterion[] }) {
  return (
    <div className="section mt-8">
      <h2 className="mb-2">Must-haves</h2>
      <ul className="mb-5 list-disc pl-5">{must_haves.map((m) => <li key={m}>{m}</li>)}</ul>
      <h2 className="mb-2">Rubric</h2>
      <table className="w-full text-sm"><tbody>
        {criteria.map((c) => <tr key={c.id} className="border-t border-line"><td className="py-2.5 pr-4 align-top font-medium">{c.name}</td><td className="py-2.5 pr-4 align-top text-muted">{c.description}</td><td className="py-2.5 text-right align-top tabular-nums">{c.weight}%</td></tr>)}
      </tbody></table>
    </div>
  );
}
