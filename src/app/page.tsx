import Link from "next/link";
import { Bot, ChevronRight, Lock, MapPin } from "lucide-react";
import { Avatar, Logo } from "@/components/ui";
import { getViewer, homeFor } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";

const STEPS: ({ kind: "ai"; title: string; who: string; text: string } | { kind: "gate"; n: number; text: string })[] = [
  { kind: "ai", title: "Write the job", who: "JD Writer", text: "Turns your rough notes into a job post and a scoring rubric. You edit it and publish it." },
  { kind: "ai", title: "Screen every CV", who: "Screener", text: "Removes names, age, gender, religion and family details first. Then scores the CV against the rubric and quotes the lines it used." },
  { kind: "gate", n: 1, text: "You choose who to interview." },
  { kind: "ai", title: "Interview in writing", who: "Interviewer", text: "Asks 5 to 7 questions about past work and scores the answers. Candidates can ask for a person instead, at any point." },
  { kind: "gate", n: 2, text: "You decide who gets an offer." },
  { kind: "ai", title: "Draft the offer", who: "Offer Writer", text: "Writes the letter from the salary and joining date you enter. The salary in the letter is checked against yours." },
  { kind: "gate", n: 3, text: "You approve the letter and send it." },
  { kind: "ai", title: "Get them ready for day one", who: "Onboarding Buddy", text: "Answers joiners' questions from your handbook, and says when to ask HR. You check their documents." },
];

const RULES = [
  ["It cannot move a candidate past a gate.", "The database refuses the move, even if the AI asks for it. Only an HR account can."],
  ["It never sees who the candidate is.", "Names, contact details, age, gender, religion and family details are removed before the CV reaches the AI."],
  ["It shows its evidence.", "Every score quotes the CV or the interview answer it rests on, and you can read the CV exactly as the AI saw it."],
  ["It keeps a record nobody can edit.", "Every step, recommendation, decision and refused attempt goes in the audit log, with a name and a time."],
];

export default async function HomePage() {
  const viewer = await getViewer();
  const db = await userClient();
  const { data: jobs } = await db.from("jobs").select("id, title, location, companies(name)").eq("status", "open").order("published_at", { ascending: false });
  return (
    <div className="bg-card">
      <header className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-5 sm:px-8">
        <Logo />
        <nav aria-label="Page" className="hidden gap-5 text-sm text-muted sm:flex">
          <a href="#how" className="hover:text-ink">How it works</a>
          <a href="#jobs" className="hover:text-ink">Open jobs</a>
          <a href="#demo" className="hover:text-ink">Demo accounts</a>
        </nav>
        <Link href={viewer ? homeFor(viewer) : "/login"} className="btn btn-quiet ml-auto">{viewer ? "Open HireDesk" : "Sign in"}</Link>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-x-12 gap-y-12 px-5 pt-10 pb-20 sm:px-8 lg:grid-cols-[1fr_31rem] lg:pt-16 lg:pb-28">
          <div>
            <h1 className="max-w-[13ch] text-[clamp(2.6rem,6vw,4.4rem)] leading-[1.02] font-bold tracking-[-0.045em]">AI does the hiring paperwork. You make every call.</h1>
            <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-muted">HireDesk drafts the job post, screens every CV, runs a first interview in writing and drafts the offer. Then it stops and waits. Nobody moves forward until a person at your company says so.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={viewer ? homeFor(viewer) : "/login"} className="btn btn-main btn-lg">{viewer ? "Open HireDesk" : "Try the demo"}</Link>
              <a href="#how" className="btn btn-quiet btn-lg">See how a hire moves</a>
            </div>
          </div>
          <GateDemo />
        </section>

        <section id="how" aria-labelledby="how-title" className="border-y border-line bg-paper">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <div className="grid gap-x-12 gap-y-4 lg:grid-cols-[1fr_2fr]">
              <div>
                <h2 id="how-title" className="text-3xl leading-tight tracking-[-0.03em]">How a hire moves</h2>
                <p className="mt-3 max-w-[36ch] text-muted">Five AI agents do the reading and writing. Three gates are yours. The AI waits at each one.</p>
              </div>
              <ol className="relative">
                {STEPS.map((s, i) => s.kind === "gate" ? (
                  <li key={i} className="relative flex items-center gap-4 py-3 pl-12">
                    <span aria-hidden className="absolute top-1/2 left-0 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-human text-white ring-4 ring-paper"><Lock className="size-3.5" strokeWidth={2.5} /></span>
                    <span className="gate-stripes flex grow flex-wrap items-baseline gap-x-3 rounded-lg px-4 py-2.5 text-human"><span className="font-semibold">Gate {s.n}</span><span className="text-ink">{s.text}</span></span>
                  </li>
                ) : (
                  <li key={i} className="relative py-4 pl-12 before:absolute before:top-0 before:bottom-0 before:left-[0.95rem] before:w-px before:bg-ai/25 first:before:top-1/2 last:before:bottom-1/2">
                    <span aria-hidden className="absolute top-5 left-0 grid size-8 place-items-center rounded-full border border-ai/30 bg-card text-sm font-semibold text-ai tabular-nums">{STEPS.slice(0, i + 1).filter((x) => x.kind === "ai").length}</span>
                    <h3 className="font-semibold">{s.title} <span className="ml-1 text-sm font-medium text-ai">{s.who}</span></h3>
                    <p className="mt-1 max-w-[58ch] text-muted">{s.text}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section aria-labelledby="rules-title" className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-2">
          <div>
            <h2 id="rules-title" className="text-3xl leading-tight tracking-[-0.03em]">What the AI is not allowed to do</h2>
            <dl className="mt-8 space-y-6">
              {RULES.map(([title, text]) => (
                <div key={title}><dt className="font-semibold">{title}</dt><dd className="mt-1 max-w-[52ch] text-muted">{text}</dd></div>
              ))}
            </dl>
          </div>
          <figure className="self-center rounded-2xl border border-line bg-paper p-6 sm:p-8">
            <figcaption className="text-sm text-muted">How a score looks to HR</figcaption>
            <div className="mt-4 rounded-[10px] border border-line bg-card p-5">
              <div className="flex items-center justify-between gap-3"><p className="font-medium">Cash and stock control</p><span className="flex gap-0.5" aria-label="4 out of 5">{[1, 2, 3, 4, 5].map((n) => <span key={n} className={`h-2 w-4 rounded-full ${n <= 4 ? "bg-ai" : "bg-ai/15"}`} />)}</span></div>
              <p className="mt-3 leading-relaxed"><q className="quote">Tallied the till every night and counted stock with <span className="removed">removed</span> each Sunday</q></p>
              <p className="mt-3 text-sm text-muted">Daily cash reconciliation and a weekly stock count, in everyday words. The name of a colleague was removed before the AI read it.</p>
            </div>
          </figure>
        </section>

        <section id="jobs" aria-labelledby="jobs-title" className="border-t border-line">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <h2 id="jobs-title" className="text-3xl tracking-[-0.03em]">Open jobs</h2>
            <p className="mt-2 text-muted">Real job pages from the demo companies. Apply to see the candidate side.</p>
            {jobs?.length ? (
              <ul className="mt-8 grid gap-3 md:grid-cols-2">
                {jobs.map((j) => {
                  const company = (j.companies as unknown as { name: string } | null)?.name ?? "";
                  return (
                    <li key={j.id}>
                      <Link href={`/careers/${j.id}`} className="group flex items-center gap-4 rounded-[10px] border border-line px-4 py-3.5 transition-colors hover:border-ink/25 hover:bg-paper/40">
                        <Avatar name={company} />
                        <span className="min-w-0 grow">
                          <span className="block truncate font-medium">{j.title}</span>
                          <span className="flex flex-wrap gap-x-3 text-sm text-muted"><span>{company}</span>{j.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3" aria-hidden />{j.location}</span>}</span>
                        </span>
                        <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="mt-6 text-muted">No jobs are open right now. Sign in as HR to publish one.</p>}
          </div>
        </section>

        <section id="demo" aria-labelledby="demo-title" className="border-t border-line bg-paper">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 md:grid-cols-[1fr_1.4fr]">
            <div>
              <h2 id="demo-title" className="text-2xl tracking-[-0.03em]">Demo accounts</h2>
              <p className="mt-2 max-w-[40ch] text-muted">This copy runs on your own computer with made-up companies and CVs. Every account uses the password <code className="rounded bg-card px-1.5 py-0.5 text-ink">Demo-pass-2026</code>.</p>
            </div>
            <table className="w-full self-start text-left text-sm">
              <thead className="text-xs text-muted"><tr><th className="pb-2 font-medium">Company</th><th className="pb-2 font-medium">Role</th><th className="pb-2 font-medium">Email</th></tr></thead>
              <tbody className="divide-y divide-line border-t border-line">
                {[["FreshMart Retail", "HR", "hr@freshmart.example"], ["FreshMart Retail", "Hiring manager", "manager@freshmart.example"], ["Nimbus Software", "HR", "hr@nimbus.example"], ["Nimbus Software", "Hiring manager", "manager@nimbus.example"]].map(([c, r, e]) => (
                  <tr key={e}><td className="py-2.5 pr-4">{c}</td><td className="py-2.5 pr-4 text-muted">{r}</td><td className="py-2.5 font-medium break-all">{e}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-8 text-sm text-muted sm:px-8">
        <Logo />
        <span>AI recommends. People decide.</span>
        <Link href="/setup" className="ml-auto hover:text-ink">Setup check</Link>
      </footer>
    </div>
  );
}

/** A slice of the pipeline board. Plays once: the Screener reads a CV, the card moves on, and stops at Gate 1. */
function GateDemo() {
  return (
    <div aria-hidden className="relative rounded-2xl border border-line bg-paper p-3 shadow-[0_24px_48px_-24px_rgb(18_40_46/0.25)] sm:p-4">
      <div className="grid grid-cols-[1fr_1fr_2.5rem] gap-3 text-xs sm:grid-cols-[1fr_1fr_2.75rem_0.6fr]">
        <p className="px-1 font-medium text-muted">Applied</p>
        <p className="px-1 font-medium text-muted">Screened</p>
        <span />
        <p className="hidden px-1 font-medium text-muted sm:block">Interview</p>

        <div className="relative z-10 col-start-1 row-start-2 min-w-0">
          <div className="demo-card rounded-lg border border-line bg-card p-3 shadow-[0_2px_8px_rgb(18_40_46/0.08)]">
            <div className="flex items-center gap-2"><Avatar name="Kavita Joshi" size="sm" /><span className="min-w-0"><span className="block truncate text-sm font-medium">Kavita Joshi</span><span className="block truncate text-muted">Store Manager</span></span></div>
            <div className="mt-2.5 grid">
              <span className="demo-reading col-start-1 row-start-1 flex items-center gap-1.5 text-ai"><Bot className="size-3.5" />Screener is reading</span>
              <span className="demo-score col-start-1 row-start-1 flex items-center gap-1.5"><span className="chip bg-good-soft text-good">Shortlist</span><span className="text-muted tabular-nums">84</span></span>
            </div>
          </div>
        </div>
        <div className="col-start-1 row-start-3 rounded-lg border border-line bg-card/70 p-3 opacity-70">
          <div className="flex items-center gap-2"><Avatar name="Rahul Verma" size="sm" /><span className="min-w-0"><span className="block truncate text-sm font-medium">Rahul Verma</span><span className="block truncate text-muted">Store Manager</span></span></div>
        </div>
        <div className="col-start-2 row-span-2 row-start-2 rounded-lg border border-dashed border-line" />

        <div className="demo-gate col-start-3 row-span-2 row-start-2 flex flex-col items-center gap-2 rounded-xl border border-human/30 bg-human-soft py-3 text-human">
          <span className="grid size-6 place-items-center rounded-full bg-current"><Lock className="size-3 text-white" strokeWidth={2.5} /></span>
          <span className="font-semibold [writing-mode:vertical-rl]">Gate 1</span>
        </div>
        <div className="col-start-4 row-span-2 row-start-2 hidden rounded-lg border border-dashed border-line sm:block" />
      </div>

      <div className="demo-ask relative mt-4 rounded-xl border border-human/35 bg-card shadow-[0_12px_32px_-12px_rgb(168_72_11/0.35)] sm:ml-auto sm:w-[85%]">
        <p className="gate-stripes flex items-center gap-2 rounded-t-xl px-4 py-1.5 text-xs font-semibold text-human"><Lock className="size-3" strokeWidth={2.5} />Gate 1: your decision</p>
        <div className="p-4">
          <p className="font-semibold">Invite Kavita to interview?</p>
          <p className="mt-1 text-sm text-muted">The Screener recommends it. It quoted 6 lines from the CV.</p>
          <div className="mt-3 flex flex-wrap gap-2"><span className="btn btn-human btn-sm">Invite to interview</span><span className="btn btn-quiet btn-sm">Do not continue</span></div>
        </div>
      </div>
    </div>
  );
}
