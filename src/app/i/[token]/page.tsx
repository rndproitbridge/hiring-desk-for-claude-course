import Link from "next/link";
import { ActionForm, Submit } from "@/components/action-form";
import { Bot } from "lucide-react";
import { Live } from "@/components/live";
import { Logo, Mark } from "@/components/ui";
import { requireCandidate } from "@/lib/auth";
import { hashToken } from "@/lib/interview-link";
import type { Turn } from "@/lib/rules/interview";
import { userClient } from "@/lib/supabase/server";
import { answer, askForHuman, resume, start, timeUp } from "./actions";
import { Countdown, Newest } from "./countdown";

export const metadata = { title: "Interview", robots: { index: false }, referrer: "no-referrer" as const };

export default async function InterviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const me = await requireCandidate(`/i/${token}`);
  const { data: i } = await (await userClient()).from("interviews")
    .select("id, status, deadline, application_id, applications(stage, jobs(title, companies(name))), interview_turns(id, turn_no, speaker, question_no, is_follow_up, content)")
    .eq("token_hash", hashToken(token)).order("turn_no", { referencedTable: "interview_turns" }).maybeSingle();
  if (!i) return <Message title="This link does not work for your account">You are signed in as {me.email}. The link works only for the person who was invited. If that is you, sign in with the email you applied with, or ask HR for a new link.</Message>;
  if (i.status === "replaced") return <Message title="This link has been replaced">Please use the newest link from HR.</Message>;
  if (i.status === "human_requested") return <Message title="A person will interview you instead" id={i.application_id}>We have told HR. They will contact you to agree a time. This does not count against you.</Message>;
  if (i.status === "completed") return <Message title="Thank you. Your interview is finished" id={i.application_id}>A person at the company will read your answers and decide what happens next.</Message>;

  const job = (i.applications as unknown as { jobs: { title: string; companies: { name: string } } }).jobs;
  const turns = i.interview_turns as unknown as (Turn & { id: string })[];
  const last = turns.at(-1);
  return (
    <div className="min-h-dvh bg-card">
    <header className="sticky top-0 z-10 border-b border-line bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-5 py-3">
        <p className="flex min-w-0 items-center gap-2.5"><Mark className="size-6 shrink-0" /><span className="truncate font-medium">{job.title} <span className="font-normal text-muted">at {job.companies.name}</span></span></p>
        {i.status === "in_progress" && <Countdown deadline={i.deadline!} onEnd={timeUp.bind(null, token)} />}
      </div>
    </header>
    <main className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-2xl flex-col px-5 pb-8">

      {i.status === "invited" ? (
        <section className="py-12">
          <span className="grid size-11 place-items-center rounded-xl bg-ai-soft text-ai"><Bot className="size-5" aria-hidden /></span>
          <h1 className="mt-5 text-3xl tracking-[-0.03em]">You will be talking to an AI</h1>
          <div className="mt-4 max-w-prose space-y-3 leading-relaxed text-muted">
            <p>An AI will ask you 5 to 7 questions about your past work, in writing. It may ask one short follow-up to each. You have 20 minutes from the moment you start.</p>
            <p>Spelling, grammar, speed and style are not scored. Only what you say about your work counts. A person reads your answers and makes the decision.</p>
            <p>You can close this page and come back to it, but the clock keeps running.</p>
          </div>
          <ActionForm action={start.bind(null, token)} className="mt-8 space-y-5">
            <label className="flex items-start gap-3 rounded-xl border border-line p-4"><input type="checkbox" name="consent" required className="mt-1 accent-ink" /> I understand that I will talk to an AI, and I agree.</label>
            <Submit busy="Starting…">Start the interview</Submit>
          </ActionForm>
        </section>
      ) : (
        <>
          <ol className="flex-1 space-y-4 py-6" aria-live="polite">
            {turns.map((t) => (
              <li key={t.id} className={`max-w-[88%] px-4 py-3 leading-relaxed whitespace-pre-line ${t.speaker === "ai" ? "rounded-2xl rounded-tl-sm bg-ai-soft" : "ml-auto w-fit rounded-2xl rounded-tr-sm bg-ink text-white"}`}>
                <span className={`mb-0.5 block text-xs ${t.speaker === "ai" ? "text-ai" : "text-white/70"}`}>{t.speaker === "ai" ? "AI interviewer" : "You"}</span>{t.content}
              </li>
            ))}
          </ol>
          {last?.speaker === "ai" ? (
            // The key gives an empty box for each new question, but keeps the text if sending fails
            <ActionForm key={last.id} action={answer.bind(null, token)} className="sticky bottom-0 -mx-5 space-y-3 border-t border-line bg-card px-5 pt-4 pb-5">
              <label className="block text-sm font-medium">Your answer<textarea name="answer" required maxLength={4000} rows={5} autoFocus className="field mt-1 text-base font-normal" /></label>
              <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted">Spelling and style are not scored.</span><Submit busy="Sending…">Send answer</Submit></div>
            </ActionForm>
          ) : (
            <ActionForm action={resume.bind(null, token)}><p className="mb-2 text-sm text-muted">Your answer is saved.</p><Submit busy="One moment…">Continue</Submit></ActionForm>
          )}
          <Newest turn={turns.length} />
        </>
      )}

      <details className="mt-8 border-t border-line pt-4 text-sm">
        <summary className="font-medium text-muted hover:text-ink">Request a human interview</summary>
        <p className="my-2 text-muted">This ends the AI interview. HR will contact you to talk instead. It does not count against you.</p>
        <ActionForm action={askForHuman.bind(null, token)}><Submit kind="human" busy="Sending…">Yes, I want to talk to a person</Submit></ActionForm>
      </details>
      <Live tables={[{ table: "interviews", filter: `id=eq.${i.id}` }, { table: "interview_turns", filter: `interview_id=eq.${i.id}` }]} />
    </main>
    </div>
  );
}

function Message({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <main className="mx-auto max-w-xl px-5 py-20"><Logo /><h1 className="mt-12 text-3xl tracking-[-0.03em]">{title}</h1><p className="mt-3 leading-relaxed text-muted">{children}</p>
      <Link href={id ? `/me/applications/${id}` : "/me"} className="btn btn-quiet mt-8">My applications</Link></main>
  );
}
