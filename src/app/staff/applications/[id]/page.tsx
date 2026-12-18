import { Fragment } from "react";
import Link from "next/link";
import { Bot, Check, FileText, Headset, Lock, Mail, Phone, X } from "lucide-react";
import { notFound } from "next/navigation";
import { ActionForm, Submit } from "@/components/action-form";
import { ActivityPanel, RUN_COLUMNS, type RunRow } from "@/components/activity-panel";
import { MarkedText, Quote, Recommendation, ScoreTable } from "@/components/evidence";
import { Live } from "@/components/live";
import { LOG_COLUMNS, Timeline, when, type LogRow } from "@/components/timeline";
import { Avatar } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { cvLink, loadApplication, type ApplicationView, type Interview, type Offer } from "@/lib/data/application";
import { weightedScore } from "@/lib/rules/screening";
import { BOARD_STAGES, GATES, gateAt, STAGE_LABELS, type Stage } from "@/lib/rules/stages";
import { userClient } from "@/lib/supabase/server";
import { createLink, decide, draftOffer, prepareQuestions, saveHumanInterview, scoreInterview, screenNow, sendOffer } from "./actions";

export const metadata = { title: "Candidate" };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireStaff();
  const found = await loadApplication(me, id);
  if (!found) notFound();
  const { application: a, interview } = found;
  const hr = me.role === "hr_admin";
  const db = await userClient();
  const [runs, log, cv] = await Promise.all([
    db.from("agent_runs").select(RUN_COLUMNS).eq("application_id", id).order("started_at", { ascending: false }).order("step_no", { referencedTable: "agent_steps" }).limit(6),
    db.from("audit_log").select(LOG_COLUMNS).eq("application_id", id).order("id", { ascending: false }).limit(60),
    cvLink(a.cv_path),
  ]);
  const working = (agent: string) => (runs.data ?? []).some((r) => r.agent === agent && r.status === "running");

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem] xl:grid-cols-[1fr_24rem]">
      <div className="min-w-0 space-y-6">
        <header>
          <Link href="/staff/pipeline" className="mb-4 inline-block text-sm text-muted hover:text-ink">Pipeline</Link>
          <div className="flex items-start gap-4">
            <Avatar name={a.candidates.full_name} size="lg" />
            <div className="min-w-0 grow">
              <div className="flex flex-wrap items-center gap-3">
                <h1>{a.candidates.full_name}</h1>
                <span data-testid="stage" className={`chip text-sm ${gateAt(a.stage) ? "bg-human-soft text-human" : "bg-paper text-ink"}`}>{STAGE_LABELS[a.stage]}</span>
              </div>
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                <Link href={`/staff/jobs/${a.job_id}`} className="font-medium text-ink hover:underline">{a.jobs.title}</Link>
                <span>Applied {when(a.created_at)}</span>
                <span className="inline-flex items-center gap-1"><Mail className="size-3.5" aria-hidden />{a.candidates.email}</span>
                <span className="inline-flex items-center gap-1"><Phone className="size-3.5" aria-hidden />{a.candidates.phone}</span>
                {cv && <a href={cv} className="inline-flex items-center gap-1 hover:text-ink" target="_blank" rel="noreferrer"><FileText className="size-3.5" aria-hidden /><span className="underline">Original CV</span></a>}
              </p>
            </div>
          </div>
          <StageBar stage={a.stage} />
        </header>

        {hr ? <NextStep a={a} interview={interview} working={working} lastDraft={(runs.data ?? []).find((r) => r.agent === "offer_writer")?.id} /> : <p className="rounded-[10px] bg-paper px-4 py-3 text-sm text-muted">HR makes the decisions at each gate. You can read everything here and share your view with them.</p>}
        {a.screenings && a.cv_redactions && <Screening a={a} screening={a.screenings} cv={a.cv_redactions} />}
        {interview && <InterviewCard interview={interview} />}
        {a.offers && a.stage !== "offer_drafted" && (
          <section className="panel p-5"><h2 className="mb-3">Offer letter <span className="font-normal text-muted">{a.offers.status}</span></h2><p className="max-w-prose font-quote text-[1.05rem] leading-relaxed whitespace-pre-line">{a.offers.letter_text}</p></section>
        )}
        {!!log.data?.length && <section className="section"><h2 className="mb-4">Timeline</h2><Timeline rows={log.data as LogRow[]} /></section>}
      </div>
      <ActivityPanel runs={(runs.data ?? []) as unknown as RunRow[]} teaching={me.company.teachingMode} filter={`application_id=eq.${id}`} empty="Each agent's steps appear here as it works." />
      <Live tables={[
        { table: "applications", filter: `id=eq.${id}` }, { table: "interviews", filter: `application_id=eq.${id}` },
        ...(interview ? [{ table: "interview_turns", filter: `interview_id=eq.${interview.id}` }, { table: "interview_scores", filter: `interview_id=eq.${interview.id}` }] : []),
      ]} />
    </div>
  );
}

/** Where this candidate is, with the three gates on the way. */
function StageBar({ stage }: { stage: Stage }) {
  const at = BOARD_STAGES.indexOf(stage);
  if (at < 0) return <p className="mt-5 rounded-[10px] bg-paper px-4 py-2.5 text-sm text-muted">This application is closed: {STAGE_LABELS[stage].toLowerCase()}.</p>;
  return (
    <ol aria-label="Progress" className="mt-6 flex flex-wrap items-center gap-x-1 gap-y-2 text-xs">
      {BOARD_STAGES.map((s, i) => {
        const gate = gateAt(s);
        return (
          <Fragment key={s}>
            <li aria-current={i === at ? "step" : undefined} className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 ${i === at ? (gate ? "bg-human-soft font-semibold text-human" : "bg-ink font-semibold text-white") : i < at ? "text-ink" : "text-muted/80"}`}>
              {i < at ? <Check className="size-3" strokeWidth={3} aria-hidden /> : <span aria-hidden className={`size-1.5 rounded-full ${i === at ? "bg-current" : "bg-line"}`} />}{STAGE_LABELS[s]}
            </li>
            {gate && <li aria-label={`Gate ${gate}`} className={`grid size-6 shrink-0 place-items-center rounded-full ${i === at ? "bg-human text-white" : i < at ? "bg-human-soft text-human" : "bg-paper text-muted"}`} title={`Gate ${gate}: HR decides`}><Lock className="size-3" strokeWidth={2.5} aria-hidden /></li>}
            {i < BOARD_STAGES.length - 1 && !gate && <li aria-hidden className={`h-px w-2 shrink-0 ${i < at ? "bg-ink/40" : "bg-line"}`} />}
          </Fragment>
        );
      })}
    </ol>
  );
}

/** A card that waits for a person. */
function Gate({ n, children }: { n: 1 | 2 | 3; children: React.ReactNode }) {
  return (
    <section aria-label={`Gate ${n}`} className="overflow-hidden rounded-xl border border-human/35 bg-card shadow-[0_1px_3px_rgb(168_72_11/0.08)]">
      <p className="gate-stripes flex items-center gap-2 px-5 py-2 text-sm font-semibold text-human"><Lock className="size-3.5" strokeWidth={2.5} aria-hidden />Gate {n}: your decision</p>
      <div className="p-5">
        <h2 className="mb-4 text-lg">{GATES[n].question}</h2>
        {children}
      </div>
    </section>
  );
}

const Decide = ({ id, gate, yes, no }: { id: string; gate: 1 | 2; yes: string; no: string }) => (
  <ActionForm action={decide.bind(null, id, gate)} className="space-y-3">
    <label className="label">Your reason<textarea name="note" rows={2} className="field mt-1 font-normal" placeholder="Needed if you say no. Saved in the audit log with your name." /></label>
    <div className="flex flex-wrap gap-2"><Submit kind="human" name="decision" value="approve" busy="Saving…">{yes}</Submit><Submit kind="bad" name="decision" value="reject" busy="Saving…">{no}</Submit></div>
  </ActionForm>
);

const Note = ({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "ai" }) => (
  <div className={`rounded-[10px] px-4 py-3 text-sm ${tone === "ai" ? "flex items-center gap-2.5 bg-ai-soft/70 text-ai" : "border border-line"}`}>
    {tone === "ai" && <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-ai border-t-transparent" />}{children}
  </div>
);

/** The one thing HR can do next. */
function NextStep({ a, interview, working, lastDraft }: { a: ApplicationView; interview: Interview | null; working: (agent: string) => boolean; lastDraft?: string }) {
  if (a.stage === "applied") {
    if (!a.consent) return <Note>This candidate said no to AI screening. We keep their name and nothing else, so there is nothing to screen. Contact them if you want to hear more.</Note>;
    if (working("screener")) return <Note tone="ai">The Screener is reading the CV. Its steps appear beside this page.</Note>;
    return (
      <div className="rounded-[10px] border border-line p-4"><p className="mb-3 text-sm">{a.cv_path ? "This CV has not been screened yet." : "The CV did not finish uploading. The candidate can apply again."}</p>
        {a.cv_path && <ActionForm action={screenNow.bind(null, a.id)}><Submit kind="ai" busy="Starting…">Run the Screener</Submit></ActionForm>}</div>
    );
  }
  if (a.stage === "screened") return <Gate n={1}><Decide id={a.id} gate={1} yes="Invite to interview" no="Do not continue" /></Gate>;
  if (a.stage === "interview_invited") return <InterviewStep id={a.id} interview={interview} working={working("interviewer")} />;
  if (a.stage === "interviewed") return <Gate n={2}><Decide id={a.id} gate={2} yes="Prepare an offer" no="Do not continue" /></Gate>;
  if (a.stage === "offer_drafted") return <Gate n={3}><OfferForms id={a.id} offer={a.offers} working={working("offer_writer")} lastDraft={lastDraft} /></Gate>;
  if (a.stage === "offer_sent") return <Note>The offer is with the candidate. They accept or decline on their own page.</Note>;
  if (a.stage === "onboarding" || a.stage === "joined") return <Note><Link href={`/staff/onboarding/${a.id}`} className="link">Open their onboarding</Link></Note>;
  return null;
}

function InterviewStep({ id, interview, working }: { id: string; interview: Interview | null; working: boolean }) {
  const timeUp = interview?.status === "in_progress" && isPast(interview.deadline!);
  const needsScoring = timeUp || interview?.status === "completed";
  if (interview?.status === "human_requested") {
    return (
      <section className="overflow-hidden rounded-xl border border-human/35">
        <p className="gate-stripes flex items-center gap-2 px-5 py-2 text-sm font-semibold text-human"><Headset className="size-3.5" aria-hidden />Your turn</p>
        <div className="p-5">
        <h2 className="mb-1 text-lg">This candidate asked to speak to a person</h2>
        <p className="mb-3 text-sm">Call them, ask about the same criteria, and write down what they said. Asking for a person must not count against them.</p>
        <ActionForm action={saveHumanInterview.bind(null, id)} className="space-y-3">
          <label className="block text-sm font-medium">Interview notes<textarea name="notes" rows={6} required className="field mt-1 font-normal" /></label>
          <Submit kind="human" busy="Saving…">Save notes and continue</Submit>
        </ActionForm>
        </div>
      </section>
    );
  }
  const text = !interview ? "There is no interview link yet." : needsScoring ? "The interview is over, but it has not been scored."
    : interview.status === "in_progress" ? "The interview is happening now. You can read it below." : "Waiting for the candidate to open their private link.";
  return (
    <section className="space-y-3 rounded-[10px] border border-line p-4">
      <p className="text-sm">{text}</p>
      <div className="flex flex-wrap items-start gap-3">
        {needsScoring && !(interview?.status === "completed" && working) && <ActionForm action={scoreInterview.bind(null, id)}><Submit kind="ai" busy="Starting…">Finish and score</Submit></ActionForm>}
        {interview?.status === "invited" && !interview.interview_plans && !working && <ActionForm action={prepareQuestions.bind(null, id)}><Submit kind="ai" busy="Starting…">Prepare the questions</Submit></ActionForm>}
        {interview?.status !== "completed" && <ActionForm action={createLink.bind(null, id)}><Submit kind="quiet" busy="Creating…">{interview ? "Create a new link" : "Create the link"}</Submit></ActionForm>}
      </div>
      {interview?.status === "invited" && <p className="text-xs text-muted">We store only a fingerprint of the link, so it cannot be shown again. A new link cancels the old one.</p>}
    </section>
  );
}

function OfferForms({ id, offer, working, lastDraft }: { id: string; offer: Offer | null; working: boolean; lastDraft?: string }) {
  return (
    <div className="space-y-5">
      <ActionForm action={draftOffer.bind(null, id)} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Salary for one year, in rupees<input name="salary" type="number" min={1000} required defaultValue={offer?.annual_salary} placeholder="620000" className="field mt-1 font-normal tabular-nums" /></label>
          <label className="text-sm font-medium">Joining date<input name="joining" type="date" required defaultValue={offer?.joining_date} className="field mt-1 font-normal" /></label>
        </div>
        <Submit kind={offer ? "quiet" : "ai"} busy="Starting…">{offer ? "Save and redraft the letter" : "Draft the letter"}</Submit>
      </ActionForm>
      {offer && working && <p className="text-sm text-ai">The Offer Writer is writing the letter.</p>}
      {offer && !working && (
        // The key puts a new draft in the box when the AI saves one
        <ActionForm key={lastDraft} action={sendOffer.bind(null, id)} className="space-y-3">
          <label className="block text-sm font-medium">Letter<textarea name="letter" rows={14} required defaultValue={offer.letter_text} className="field mt-1 font-normal" /></label>
          <div className="flex gap-2"><Submit kind="human" name="intent" value="send" busy="Sending…">Approve and send</Submit><Submit kind="quiet" name="intent" value="save" busy="Saving…">Save only</Submit></div>
        </ActionForm>
      )}
      <details className="text-sm"><summary>Do not make an offer</summary>
        <ActionForm action={decide.bind(null, id, 3)} className="mt-2 flex flex-wrap items-end gap-2">
          <label className="grow font-medium">Reason<input name="note" required className="field mt-1 font-normal" /></label><Submit kind="bad" name="decision" value="reject">Close application</Submit>
        </ActionForm>
      </details>
    </div>
  );
}

function Screening({ a, screening: s, cv }: { a: ApplicationView; screening: NonNullable<ApplicationView["screenings"]>; cv: NonNullable<ApplicationView["cv_redactions"]> }) {
  const quotes = [...s.criteria.map((c) => c.quote), ...s.must_haves.map((m) => m.quote), s.transferable?.quote];
  return (
    <section aria-label="Screening" className="panel p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-6 place-items-center rounded-md bg-ai-soft text-ai"><Bot className="size-3.5" aria-hidden /></span>
        <h2>The Screener recommends</h2><Recommendation value={s.recommendation} />
        <span className="ml-auto text-sm"><span className="text-xl font-semibold tabular-nums">{Math.round(s.score)}</span><span className="text-muted"> out of 100</span></span>
      </div>
      <p className="mt-2 max-w-prose">{s.summary}</p>
      {s.override_reason && <p className="mt-3 rounded-md bg-human-soft px-3 py-2 text-sm"><strong>Changed by our rules.</strong> {s.override_reason}</p>}
      {s.transferable && <p className="mt-3 text-sm"><strong>Relevant experience from another field.</strong> {s.transferable.reason} <Quote>{s.transferable.quote}</Quote></p>}
      {!!cv.flags.length && (
        <div className="mt-3 rounded-md bg-bad-soft px-3 py-2 text-sm"><strong className="text-bad">This CV contains text that looks like orders to an AI.</strong> It was ignored. Read it yourself:
          <ul className="mt-1 list-disc pl-5">{cv.flags.map((f) => <li key={f}>{f}</li>)}</ul></div>
      )}
      <ul className="mt-4 space-y-1.5 text-sm">
        {s.must_haves.map((m) => (
          <li key={m.text} className="flex gap-2">{m.met ? <Check className="mt-0.5 size-4 shrink-0 text-good" aria-hidden /> : <X className="mt-0.5 size-4 shrink-0 text-bad" aria-hidden />}
            <span><span className="font-medium">{m.text}</span>{m.met ? " " : ": not found in the CV"}{m.quote && <Quote>{m.quote}</Quote>}</span></li>
        ))}
      </ul>
      <div className="mt-3 border-t border-line"><ScoreTable rows={s.criteria} /></div>
      <details className="mt-2 border-t border-line pt-3 text-sm">
        <summary className="font-medium">Why? Read the CV as the AI saw it</summary>
        <p className="my-2 text-muted">Yellow lines are the evidence quoted above. {cv.removed.length ? `Removed before the AI read it: ${cv.removed.map((r) => `${r.kind} (${r.count})`).join(", ")}.` : ""}</p>
        <div className="max-h-[32rem] overflow-y-auto rounded-lg bg-paper p-4"><MarkedText text={cv.redacted_text} quotes={quotes} /></div>
      </details>
      {a.ml_scores && <p className="mt-3 border-t border-line pt-3 text-sm text-muted">The small ML model gives this CV {Math.round(a.ml_scores.score * 100)} out of 100. It is for comparison only and decides nothing. <Link href="/staff/ml" className="link">How good is it?</Link></p>}
    </section>
  );
}

function InterviewCard({ interview: i }: { interview: Interview }) {
  const scores = i.interview_scores, notes = i.interview_plans?.human_notes;
  if (!i.interview_turns.length && !notes) return null;
  const complete = i.status === "completed";
  return (
    <section aria-label="Interview" className="panel p-5">
      <div className="flex flex-wrap items-center gap-3"><h2>Interview</h2>{!!scores.length && complete && <span className="ml-auto text-sm"><span className="text-xl font-semibold tabular-nums">{Math.round(weightedScore(scores))}</span><span className="text-muted"> out of 100</span></span>}</div>
      {notes && <><p className="mt-2 text-sm text-muted">Held by a person, at the candidate&apos;s request.</p><p className="mt-2 whitespace-pre-line">{notes}</p></>}
      {!!scores.length && <ScoreTable rows={scores.map((s) => ({ ...s, id: s.criterion_id, name: s.criterion_name }))} />}
      {!!i.interview_turns.length && (
        <details open={!complete} className="mt-2 border-t border-line pt-3"><summary className="text-sm font-medium">Transcript</summary>
          <ol className="mt-3 space-y-3 text-sm">
            {i.interview_turns.map((t) => (
              <li key={t.id} className={`max-w-[85%] rounded-lg px-3 py-2 ${t.speaker === "ai" ? "bg-ai-soft" : "ml-auto bg-paper"}`}>
                <p className="text-xs text-muted">{t.speaker === "ai" ? `AI interviewer${t.is_follow_up ? ", follow-up" : ""}` : "Candidate"}</p>
                {t.speaker === "ai" ? <p className="whitespace-pre-line">{t.content}</p> : <MarkedText text={t.content} quotes={scores.map((s) => s.quote)} />}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

const isPast = (iso: string) => +new Date(iso) < Date.now();
