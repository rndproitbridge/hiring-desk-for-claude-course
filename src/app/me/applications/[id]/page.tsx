import Link from "next/link";
import { notFound } from "next/navigation";
import { Bell, Bot, Check, Clock } from "lucide-react";
import { CandidateProgress } from "@/components/candidate-progress";
import { ActionForm, Submit } from "@/components/action-form";
import { Live } from "@/components/live";
import { requireCandidate } from "@/lib/auth";
import { CANDIDATE_STATUS } from "@/lib/rules/candidate-words";
import { isOpen, type Stage } from "@/lib/rules/stages";
import { userClient } from "@/lib/supabase/server";
import { acceptOffer, askBuddy, declineOffer, readNotification, submitItem, withdraw } from "./actions";

export const metadata = { title: "My application" };

type Item = { id: string; kind: "document" | "form" | "policy" | "task"; title: string; help: string; needs_last4: boolean; status: "pending" | "submitted" | "done"; last4: string | null; signed_at: string | null };
type Message = { id: string; role: "user" | "assistant"; content: string; citations: { id: string; title: string }[]; created_at: string };

export default async function MyApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireCandidate(`/me/applications/${id}`);
  const db = await userClient();
  const { data } = await db.from("applications").select("stage, consent, company_id, jobs(title, companies(name)), offers(letter_text, status), onboarding(start_date, day1_plan)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const a = data as unknown as { stage: Stage; consent: boolean; company_id: string; jobs: { title: string; companies: { name: string } }; offers: { letter_text: string } | null; onboarding: { start_date: string; day1_plan: string } | null };
  const { data: news } = await db.from("notifications").select("id, message").eq("application_id", id).is("read_at", null).order("created_at");
  const status = a.stage === "applied" && !a.consent ? { title: "Application received", next: "You asked us not to use AI on your CV, so we kept only your name and contact details. HR can contact you directly." } : CANDIDATE_STATUS[a.stage];
  const joining = a.stage === "onboarding" || a.stage === "joined";
  return (
    <>
      <Link href="/me" className="mb-6 inline-block text-sm text-muted hover:text-ink">My applications</Link>
      <p className="text-muted"><span className="font-medium text-ink">{a.jobs.title}</span> at {a.jobs.companies.name}</p>
      <h1 data-testid="status" className="mt-2 text-[2rem] leading-tight tracking-[-0.03em]">{status.title}</h1>
      <p className="mt-2 max-w-prose text-muted">{status.next}</p>
      <CandidateProgress stage={a.stage} />
      {!!news?.length && (
        <ul className="mt-8 space-y-2 text-sm">{news.map((n) => (
          <li key={n.id} className="flex items-center justify-between gap-3 rounded-lg bg-human-soft px-4 py-2.5"><span className="flex items-center gap-2"><Bell className="size-4 shrink-0 text-human" aria-hidden />{n.message}</span><form action={readNotification.bind(null, id, n.id)}><button className="text-muted hover:text-ink">Dismiss</button></form></li>
        ))}</ul>
      )}
      {a.offers && !joining && (
        <section className="mt-10 overflow-hidden rounded-2xl border border-line shadow-[0_16px_40px_-28px_rgb(18_40_46/0.35)]">
          <h2 className="border-b border-line bg-paper/60 px-6 py-3 text-sm">Your offer letter</h2>
          <p className="px-6 py-8 font-quote text-lg leading-relaxed whitespace-pre-line sm:px-10">{a.offers.letter_text}</p>
          {a.stage === "offer_sent" && (
            <div className="flex flex-wrap gap-3 border-t border-line bg-paper/40 px-6 py-4"><ActionForm action={acceptOffer.bind(null, id)}><Submit busy="Accepting…">Accept the offer</Submit></ActionForm><ActionForm action={declineOffer.bind(null, id)}><Submit kind="quiet" busy="Declining…">Decline</Submit></ActionForm></div>
          )}
        </section>
      )}
      {joining && a.onboarding && <Onboarding id={id} companyId={a.company_id} plan={a.onboarding} open={a.stage === "onboarding"} />}
      {isOpen(a.stage) && (
        <details className="mt-16 border-t border-line pt-4 text-sm text-muted"><summary className="hover:text-ink">Withdraw my application</summary>
          <p className="my-2 text-muted">This cannot be undone.</p><ActionForm action={withdraw.bind(null, id)}><Submit kind="bad" busy="Withdrawing…">Withdraw</Submit></ActionForm></details>
      )}
      <Live tables={[{ table: "applications", filter: `id=eq.${id}` }, { table: "onboarding_items", filter: `application_id=eq.${id}` }, { table: "buddy_messages", filter: `application_id=eq.${id}` }, { table: "notifications", filter: `application_id=eq.${id}` }]} />
    </>
  );
}

async function Onboarding({ id, companyId, plan, open }: { id: string; companyId: string; plan: { start_date: string; day1_plan: string }; open: boolean }) {
  const db = await userClient();
  const [items, messages, handbook] = await Promise.all([
    db.from("onboarding_items").select("id, kind, title, help, needs_last4, status, last4, signed_at").eq("application_id", id).order("position"),
    db.from("buddy_messages").select("id, role, content, citations, created_at").eq("application_id", id).order("created_at").limit(60),
    db.from("handbook_sections").select("id, title, body").eq("company_id", companyId).order("position"),
  ]);
  const list = (items.data ?? []) as Item[], chat = (messages.data ?? []) as Message[];
  const finished = list.filter((i) => i.status === "done").length;
  return (
    <div className="mt-10 space-y-10">
      <section aria-labelledby="checklist">
        <div className="mb-2 flex items-baseline justify-between"><h2 id="checklist" className="text-lg">Your checklist</h2><span className="text-sm text-muted tabular-nums">{finished} of {list.length} done</span></div>
        <div className="mb-4 h-1.5 rounded-full bg-ink/8"><div className="h-1.5 rounded-full bg-good transition-[width] duration-500" style={{ width: `${(finished / Math.max(1, list.length)) * 100}%` }} /></div>
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">{list.map((i) => <ChecklistItem key={i.id} id={id} item={i} open={open} />)}</ul>
      </section>
      <section className="rounded-xl bg-paper p-6"><h2 className="text-lg">Your first day</h2><p className="mb-3 text-sm text-muted">{new Date(`${plan.start_date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</p><p className="whitespace-pre-line tabular-nums">{plan.day1_plan}</p></section>
      <section className="rounded-xl border border-line p-5 sm:p-6" aria-labelledby="buddy">
        <h2 id="buddy" className="flex items-center gap-2 text-lg"><span className="grid size-6 place-items-center rounded-md bg-ai-soft text-ai"><Bot className="size-3.5" aria-hidden /></span>Ask the Onboarding Buddy</h2>
        <p className="mt-1 text-sm text-muted">This is an AI. It answers only from the company handbook and your checklist, and tells you when to ask HR.</p>
        {!!chat.length && (
          <ol className="mt-4 space-y-3" aria-live="polite">{chat.map((m) => (
            <li key={m.id} className={`max-w-[88%] px-4 py-2.5 ${m.role === "assistant" ? "rounded-2xl rounded-tl-sm bg-ai-soft" : "ml-auto w-fit rounded-2xl rounded-tr-sm bg-ink text-white"}`}>{m.content}
              {!!m.citations.length && <span className="mt-1 block text-xs text-muted">From the handbook: {m.citations.map((c, n) => <span key={c.id}>{n > 0 && ", "}<a href={`#s-${c.id}`} className="underline">{c.title}</a></span>)}</span>}</li>
          ))}
            {chat.at(-1)?.role === "user" && <li className="flex items-center gap-2 text-sm text-ai"><span className="size-3 animate-spin rounded-full border-2 border-ai border-t-transparent" />Looking it up…</li>}
          </ol>
        )}
        <ActionForm key={chat.length} action={askBuddy.bind(null, id)} className="mt-4">
          <div className="flex gap-2"><input name="question" aria-label="Your question" required maxLength={1000} placeholder="How many days of leave do I get?" className="field h-9" /><Submit busy="Sending…">Ask</Submit></div>
        </ActionForm>
      </section>
      {!!handbook.data?.length && (
        <section aria-labelledby="handbook"><h2 id="handbook" className="mb-3 text-lg">Company handbook</h2>
          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">{handbook.data.map((s) => <details key={s.id} id={`s-${s.id}`} className="px-5 py-3"><summary className="font-medium">{s.title}</summary><p className="mt-2 max-w-prose text-sm whitespace-pre-line">{s.body}</p></details>)}</div></section>
      )}
    </div>
  );
}

function ChecklistItem({ id, item: i, open }: { id: string; item: Item; open: boolean }) {
  const field = "field mt-1 font-normal";
  return (
    <li className="px-5 py-4" data-item={i.title}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-full ${i.status === "done" ? "bg-good text-white" : i.status === "submitted" ? "bg-human-soft text-human" : "border border-line"}`}>{i.status === "done" && <Check className="size-3.5" strokeWidth={3} />}{i.status === "submitted" && <Clock className="size-3.5" />}</span>
        <p className="grow font-medium">{i.title}</p>
        <span className={`text-sm ${i.status === "done" ? "text-good" : "text-muted"}`}>{i.status === "done" ? (i.kind === "policy" ? "Signed" : "Done") : i.status === "submitted" ? "Sent. HR is checking it" : "To do"}</span></div>
      {i.last4 && <p className="pl-9 text-sm text-muted tabular-nums">•••• {i.last4}</p>}
      {i.status === "pending" && open && (
        <div className="pl-9"><p className="mt-1 mb-3 text-sm text-muted">{i.help}</p>
          <ActionForm action={submitItem.bind(null, id, i.id)} className="flex flex-wrap items-end gap-3 text-sm">
            {i.kind === "document" && <><label className="font-medium">File (PDF, PNG or JPG)<input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg" className={field} /></label>{i.needs_last4 && <label className="font-medium">Last 4 characters of the number<input name="last4" required pattern="[0-9A-Za-z]{4}" maxLength={4} autoComplete="off" className={field} /></label>}</>}
            {i.kind === "form" && [["name", "Their name"], ["relation", "Relation to you"], ["phone", "Phone"]].map(([name, label]) => <label key={name} className="font-medium">{label}<input name={name} required maxLength={120} className={field} /></label>)}
            {i.kind === "policy" && <label className="flex items-center gap-2"><input type="checkbox" name="agree" required /> I have read it and I agree</label>}
            <Submit kind="quiet" busy="Sending…">{{ document: "Send", form: "Send", policy: "Sign", task: "Mark as done" }[i.kind]}</Submit>
          </ActionForm></div>
      )}
    </li>
  );
}
