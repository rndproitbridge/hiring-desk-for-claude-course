import Link from "next/link";
import { Lock, Plus } from "lucide-react";
import { Recommendation } from "@/components/evidence";
import { Live } from "@/components/live";
import { Avatar, PageHeader, since } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { BOARD_STAGES, STAGE_LABELS, type Stage } from "@/lib/rules/stages";
import { userClient } from "@/lib/supabase/server";

export const metadata = { title: "Pipeline" };

type Card = {
  id: string; stage: Stage; consent: boolean; stage_changed_at: string;
  candidates: { full_name: string }; jobs: { title: string };
  screenings: { recommendation: "shortlist" | "hold" | "reject"; score: number } | null;
  agent_runs: { status: string }[];
};
// The gate sits on the way out of these stages.
const GATE_AFTER: Partial<Record<Stage, number>> = { screened: 1, interviewed: 2, offer_drafted: 3 };

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const me = await requireStaff();
  const { job } = await searchParams;
  const db = await userClient();
  let query = db.from("applications")
    .select("id, stage, consent, stage_changed_at, candidates(full_name), jobs(title), screenings(recommendation, score), agent_runs(status)")
    .eq("company_id", me.company.id).order("stage_changed_at", { ascending: false });
  if (job) query = query.eq("job_id", job);
  const [{ data }, { data: jobs }] = await Promise.all([
    query, db.from("jobs").select("id, title").eq("company_id", me.company.id).neq("status", "draft").order("created_at"),
  ]);
  const cards = (data ?? []) as unknown as Card[];
  const closed = cards.filter((c) => !BOARD_STAGES.includes(c.stage));
  const visible = cards.length - closed.length;
  return (
    <>
      <PageHeader title="Pipeline" help="Candidates move by themselves until they reach a gate. Only HR opens a gate.">
        {me.role === "hr_admin" && <Link href="/staff/jobs/new" className="btn btn-quiet"><Plus className="size-4" aria-hidden />New job</Link>}
      </PageHeader>
      <nav aria-label="Filter by job" className="mb-5 flex flex-wrap items-center gap-1.5">
        {[{ id: "", title: "All jobs" }, ...(jobs ?? [])].map((j) => (
          <Link key={j.id} href={j.id ? `?job=${j.id}` : "?"} aria-current={(job ?? "") === j.id ? "true" : undefined} className="pill">{j.title}</Link>
        ))}
        <span className="ml-auto text-sm text-muted tabular-nums">{visible} active</span>
      </nav>
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10">
        {BOARD_STAGES.map((stage) => {
          const here = cards.filter((c) => c.stage === stage);
          const gate = GATE_AFTER[stage];
          return (
            <div key={stage} className="flex shrink-0 gap-2">
              <section aria-label={STAGE_LABELS[stage]} data-stage={stage} className="flex w-56 flex-col rounded-xl bg-paper/70 p-1.5">
                <h2 className="flex items-center justify-between px-2 pt-1.5 pb-2.5 text-sm">
                  <span>{STAGE_LABELS[stage]}</span>
                  <span className={`rounded-md px-1.5 text-xs tabular-nums ${gate && here.length ? "bg-human-soft font-semibold text-human" : "text-muted"}`}>{here.length}</span>
                </h2>
                <ul className="min-h-72 flex-1 space-y-1.5">
                  {here.map((c) => (
                    <li key={c.id} className="animate-arrive">
                      <Link href={`/staff/applications/${c.id}`} className="block rounded-lg border border-line bg-card p-3 text-sm shadow-[0_1px_2px_rgb(18_40_46/0.05)] transition hover:border-ink/25 hover:shadow-[0_2px_6px_rgb(18_40_46/0.08)]">
                        <span className="flex items-center gap-2.5">
                          <Avatar name={c.candidates.full_name} size="sm" />
                          <span className="min-w-0"><span className="block truncate font-medium">{c.candidates.full_name}</span><span className="block truncate text-xs text-muted">{c.jobs.title}</span></span>
                        </span>
                        <span className="mt-2.5 flex items-center gap-2 text-xs">
                          {c.screenings && <><Recommendation value={c.screenings.recommendation} /><span className="text-muted tabular-nums">{Math.round(c.screenings.score)}</span></>}
                          {!c.consent && <span className="min-w-0 text-bad">No consent, not screened</span>}
                          {stage === "applied" && c.agent_runs.some((r) => r.status === "running") && <span className="flex items-center gap-1 text-ai"><span className="size-2.5 animate-spin rounded-full border-2 border-ai border-t-transparent" />Screening now</span>}
                          <span className="ml-auto shrink-0 text-muted tabular-nums" title="Time in this stage">{since(c.stage_changed_at)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
              {gate && <Gate number={gate} waiting={here.length} />}
            </div>
          );
        })}
      </div>
      {!!closed.length && (
        <details className="section mt-4 text-sm">
          <summary className="font-medium">Closed applications <span className="font-normal text-muted tabular-nums">{closed.length}</span></summary>
          <ul className="mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
            {closed.map((c) => <li key={c.id} className="flex items-baseline justify-between gap-3 py-1"><Link className="link truncate" href={`/staff/applications/${c.id}`}>{c.candidates.full_name}</Link> <span className="shrink-0 text-muted">{STAGE_LABELS[c.stage]}</span></li>)}
          </ul>
        </details>
      )}
      <Live tables={[{ table: "applications", filter: `company_id=eq.${me.company.id}` }, { table: "agent_runs", filter: `company_id=eq.${me.company.id}` }]} />
    </>
  );
}

/** A locked door between two columns. It lights up when someone is waiting at it. */
function Gate({ number, waiting }: { number: number; waiting: number }) {
  return (
    <div className="flex w-12 flex-col items-center pt-1" title={`Gate ${number}: HR decides`}>
      <div className={`flex w-full flex-1 flex-col items-center gap-2 rounded-xl border py-4 text-center text-xs ${waiting ? "gate-stripes border-human/30 text-human" : "border-dashed border-line text-muted"}`}>
        <span className={`grid size-7 place-items-center rounded-full ${waiting ? "bg-human text-white" : "bg-paper"}`}><Lock className="size-3.5" strokeWidth={2.5} aria-hidden /></span>
        <span className="font-semibold [writing-mode:vertical-rl]">Gate {number}{waiting > 0 && <span className="font-normal">, {waiting} waiting</span>}</span>
      </div>
    </div>
  );
}
