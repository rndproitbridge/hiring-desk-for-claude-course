import Link from "next/link";
import { Bot, ChevronRight, FileCheck2, Headset, Inbox } from "lucide-react";
import { Recommendation } from "@/components/evidence";
import { Live } from "@/components/live";
import { when } from "@/components/timeline";
import { Avatar, Empty, GateTag, PageHeader, since } from "@/components/ui";
import { AGENT_NAMES } from "@/components/activity-panel";
import { requireStaff } from "@/lib/auth";
import { BOARD_STAGES, gateAt, GATE_STAGES, STAGE_LABELS, type Stage } from "@/lib/rules/stages";
import { userClient } from "@/lib/supabase/server";

export const metadata = { title: "Today" };

type Waiting = {
  id: string; stage: Stage; stage_changed_at: string;
  candidates: { full_name: string }; jobs: { title: string };
  screenings: { recommendation: "shortlist" | "hold" | "reject"; score: number } | null;
  interviews: { status: string }[] | { status: string } | null;
};
type Run = {
  id: string; agent: string; status: "running" | "done" | "failed"; started_at: string; application_id: string | null; job_id: string | null;
  applications: { candidates: { full_name: string } } | null; jobs: { title: string } | null;
};

export default async function TodayPage() {
  const me = await requireStaff();
  const hr = me.role === "hr_admin";
  const db = await userClient();
  const [apps, runs, jobs, checks] = await Promise.all([
    db.from("applications").select("id, stage, stage_changed_at, candidates(full_name), jobs(title), screenings(recommendation, score), interviews(status)")
      .eq("company_id", me.company.id).order("stage_changed_at"),
    db.from("agent_runs").select("id, agent, status, started_at, application_id, job_id, applications(candidates(full_name)), jobs(title)")
      .eq("company_id", me.company.id).order("started_at", { ascending: false }).limit(8),
    db.from("jobs").select("id, title, location, applications(count)").eq("company_id", me.company.id).eq("status", "open").order("published_at", { ascending: false }),
    hr ? db.from("onboarding_items").select("application_id").eq("company_id", me.company.id).eq("status", "submitted") : Promise.resolve({ data: [] }),
  ]);
  const all = (apps.data ?? []) as unknown as Waiting[];
  const asked = (a: Waiting) => [a.interviews ?? []].flat().some((i) => i.status === "human_requested");
  const waiting = all.filter((a) => GATE_STAGES.includes(a.stage) || (a.stage === "interview_invited" && asked(a)));
  const toCheck = new Set((checks.data ?? []).map((c) => c.application_id)).size;
  const counts = BOARD_STAGES.map((s) => ({ stage: s, n: all.filter((a) => a.stage === s).length }));
  const most = Math.max(1, ...counts.map((c) => c.n));

  return (
    <>
      <PageHeader title="Today" help={waiting.length
        ? `${waiting.length} candidate${waiting.length > 1 ? "s are" : " is"} waiting for ${hr ? "your" : "an HR"} decision. The AI has done the reading; the call is ${hr ? "yours" : "HR's"}.`
        : "Nobody is waiting at a gate. The AI keeps working on new applications as they arrive."}>
        <Link href="/staff/pipeline" className="btn btn-quiet">Open the pipeline</Link>
      </PageHeader>

      <div className="grid gap-10 xl:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-10">
          <section aria-labelledby="waiting">
            <h2 id="waiting" className="mb-3 flex items-center gap-2">{hr ? "Waiting for you" : "Waiting for HR"}<span className="text-sm font-normal text-muted tabular-nums">{waiting.length}</span></h2>
            {waiting.length ? (
              <ul className="panel divide-y divide-line overflow-hidden">
                {waiting.map((a) => <WaitingRow key={a.id} a={a} asked={asked(a)} />)}
              </ul>
            ) : (
              <Empty icon={<Inbox className="size-5" />} title="Nothing to decide right now">
                New CVs are screened as they arrive. When the Screener finishes one, it waits here for {hr ? "you" : "HR"} at Gate 1.
              </Empty>
            )}
            {toCheck > 0 && (
              <Link href="/staff/onboarding" className="mt-3 flex items-center gap-3 rounded-[10px] border border-line px-4 py-3 text-sm hover:bg-paper/60">
                <FileCheck2 className="size-4 text-human" aria-hidden />
                <span className="grow"><span className="font-medium">{toCheck} joiner{toCheck > 1 ? "s have" : " has"} sent documents</span> <span className="text-muted">to check before their first day</span></span>
                <ChevronRight className="size-4 text-muted" aria-hidden />
              </Link>
            )}
          </section>

          <section aria-labelledby="ai-did">
            <h2 id="ai-did" className="mb-1">What the AI did</h2>
            <p className="mb-3 text-sm text-muted">Every step is saved. Open a candidate or job to read them.</p>
            {(runs.data ?? []).length ? (
              <ol className="space-y-px">
                {(runs.data as unknown as Run[]).map((r) => {
                  const subject = r.applications?.candidates.full_name ?? r.jobs?.title ?? "";
                  const href = r.application_id ? `/staff/applications/${r.application_id}` : r.job_id ? `/staff/jobs/${r.job_id}` : null;
                  const line = (
                    <>
                      <span className={`grid size-7 shrink-0 place-items-center rounded-full ${r.status === "failed" ? "bg-bad-soft text-bad" : "bg-ai-soft text-ai"}`}><Bot className="size-3.5" aria-hidden /></span>
                      <span className="min-w-0 grow truncate"><span className="font-medium text-ai">{AGENT_NAMES[r.agent]}</span> {VERB[r.agent]} <span className="font-medium">{subject}</span></span>
                      <span className={`shrink-0 text-xs ${r.status === "failed" ? "text-bad" : "text-muted"}`}>{r.status === "running" ? "working now" : r.status === "failed" ? "stopped" : when(r.started_at)}</span>
                    </>
                  );
                  return <li key={r.id}>{href ? <Link href={href} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-paper/70">{line}</Link> : <div className="flex items-center gap-3 px-2 py-2 text-sm">{line}</div>}</li>;
                })}
              </ol>
            ) : <p className="rounded-[10px] border border-dashed border-line px-4 py-5 text-sm text-muted">No agent has run in this copy yet. The demo candidates were loaded already screened. Create a job, or apply for one, to watch an agent work.</p>}
          </section>
        </div>

        <aside className="space-y-10">
          <section aria-labelledby="glance">
            <h2 id="glance" className="mb-3">Pipeline</h2>
            <ul className="space-y-1.5 text-sm">
              {counts.map(({ stage, n }) => (
                <li key={stage}>
                  <Link href="/staff/pipeline" className="grid grid-cols-[6.5rem_1fr_1.5rem] items-center gap-3 rounded-md py-0.5 hover:text-ink">
                    <span className="truncate text-muted">{STAGE_LABELS[stage]}</span>
                    <span className="h-2 rounded-full bg-paper"><span className={`block h-2 rounded-full ${gateAt(stage) && n ? "bg-human-bright" : "bg-ink/25"}`} style={{ width: `${(n / most) * 100}%` }} /></span>
                    <span className="text-right tabular-nums">{n}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">Marigold bars are candidates waiting at a gate.</p>
          </section>
          <section aria-labelledby="open-jobs">
            <div className="mb-3 flex items-baseline justify-between"><h2 id="open-jobs">Open jobs</h2><Link href="/staff/jobs" className="text-sm text-muted hover:text-ink">All jobs</Link></div>
            {jobs.data?.length ? (
              <ul className="space-y-1">
                {jobs.data.map((j) => (
                  <li key={j.id}><Link href={`/staff/pipeline?job=${j.id}`} className="-mx-2 flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-paper/70">
                    <span className="min-w-0"><span className="block truncate font-medium">{j.title}</span><span className="block truncate text-xs text-muted">{j.location}</span></span>
                    <span className="shrink-0 text-muted tabular-nums">{(j.applications as unknown as { count: number }[])[0].count}</span>
                  </Link></li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">No open jobs. {hr && <Link href="/staff/jobs/new" className="link">Create one</Link>}</p>}
          </section>
        </aside>
      </div>
      <Live tables={[{ table: "applications", filter: `company_id=eq.${me.company.id}` }, { table: "agent_runs", filter: `company_id=eq.${me.company.id}` }]} />
    </>
  );
}

const VERB: Record<string, string> = { jd_writer: "drafted", screener: "screened", interviewer: "interviewed", offer_writer: "wrote an offer for", onboarding_buddy: "answered" };
const ASK = { 1: "Invite to interview?", 2: "Make an offer?", 3: "Send the letter?" } as const;

function WaitingRow({ a, asked }: { a: Waiting; asked: boolean }) {
  const gate = gateAt(a.stage);
  return (
    <li>
      <Link href={`/staff/applications/${a.id}`} className="group relative flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 pr-4 pl-5 hover:bg-paper/50">
        <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-human-bright" />
        <Avatar name={a.candidates.full_name} />
        <span className="min-w-0 grow basis-40">
          <span className="block truncate font-medium">{a.candidates.full_name}</span>
          <span className="block truncate text-sm text-muted">{a.jobs.title}</span>
        </span>
        <span className="flex min-w-0 basis-full items-center gap-2 text-sm sm:basis-auto">
          {gate ? <><GateTag n={gate} /><span className="text-muted">{ASK[gate]}</span></>
            : asked && <span className="chip bg-human-soft text-human"><Headset className="size-3" aria-hidden />Asked for a person</span>}
        </span>
        <span className="ml-auto flex items-center gap-3 text-xs">
          {a.screenings && gate === 1 && <span className="flex items-center gap-1.5"><Recommendation value={a.screenings.recommendation} /><span className="text-muted tabular-nums">{Math.round(a.screenings.score)}</span></span>}
          <span className="w-16 text-right text-muted tabular-nums" title={`In ${STAGE_LABELS[a.stage]} since ${when(a.stage_changed_at)}`}>{since(a.stage_changed_at)}</span>
          <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </Link>
    </li>
  );
}
