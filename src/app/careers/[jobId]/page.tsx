import Link from "next/link";
import { notFound } from "next/navigation";
import { EyeOff, MapPin, UserRound } from "lucide-react";
import { ActionForm, Submit } from "@/components/action-form";
import { Mark } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";
import { applyForJob } from "./actions";

export const metadata = { title: "Job" };

export default async function CareersPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const db = await userClient();
  const [viewer, { data: job }] = await Promise.all([
    getViewer(), db.from("jobs").select("title, location, jd_text, companies(name, about)").eq("id", jobId).eq("status", "open").maybeSingle(),
  ]);
  if (!job) notFound();
  const company = job.companies as unknown as { name: string; about: string };
  const field = "field mt-1 h-10 font-normal";
  return (
    <div className="min-h-dvh bg-card">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4 sm:px-8">
          <span aria-hidden className="grid size-9 place-items-center rounded-lg bg-ink text-sm font-bold text-white">{company.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}</span>
          <span className="font-semibold">{company.name}</span>
          <span className="ml-auto text-sm text-muted">Careers</span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pt-12 pb-20 sm:px-8">
        <h1 className="max-w-3xl text-[clamp(2.2rem,5vw,3.4rem)] leading-[1.05] font-bold tracking-[-0.04em]">{job.title}</h1>
        <p className="mt-4 flex flex-wrap gap-2 text-sm">
          {job.location && <span className="chip bg-paper px-2.5 py-1 text-sm text-ink"><MapPin className="size-3.5" aria-hidden />{job.location}</span>}
          <span className="chip bg-paper px-2.5 py-1 text-sm text-ink"><UserRound className="size-3.5" aria-hidden />A person decides every step</span>
        </p>

        <div className="mt-12 grid items-start gap-12 lg:grid-cols-[1fr_24rem]">
          <article className="min-w-0">
            <div className="max-w-[68ch] text-[1.05rem] leading-relaxed whitespace-pre-line">{job.jd_text}</div>
            <section className="section mt-12 max-w-[68ch]">
              <h2 className="mb-2 text-lg">About {company.name}</h2>
              <p className="leading-relaxed whitespace-pre-line text-muted">{company.about}</p>
            </section>
          </article>

          <section aria-labelledby="apply" className="rounded-2xl border border-line bg-card p-6 shadow-[0_16px_40px_-24px_rgb(18_40_46/0.3)] lg:sticky lg:top-6">
            <h2 id="apply" className="text-xl">Apply</h2>
            {viewer?.kind === "staff" ? <p className="mt-3 text-sm text-muted">You are signed in as staff. Candidates see the application form here.</p> : (
              <ActionForm action={applyForJob.bind(null, jobId)} className="mt-5 space-y-4">
                <label className="label">Full name<input name="fullName" required autoComplete="name" className={field} /></label>
                <label className="label">Phone<input name="phone" type="tel" required autoComplete="tel" className={field} /></label>
                {viewer ? <p className="rounded-lg bg-paper px-3 py-2 text-sm text-muted">Applying as <span className="text-ink">{viewer.email}</span></p> : (
                  <>
                    <label className="label">Email<input name="email" type="email" required autoComplete="email" className={field} /></label>
                    <label className="label">Choose a password<input name="password" type="password" required minLength={8} autoComplete="new-password" className={field} />
                      <span className="hint">So you can come back and check your application. <Link className="link text-ink" href={`/login?next=/careers/${jobId}`}>Already have an account?</Link></span>
                    </label>
                  </>
                )}
                <fieldset className="rounded-xl bg-paper p-4 text-sm">
                  <legend className="sr-only">May an AI read your CV?</legend>
                  <p aria-hidden className="flex items-center gap-2 font-medium"><EyeOff className="size-4 text-ai" />May an AI read your CV?</p>
                  <p className="mt-1.5 text-muted">It compares your CV with the job and makes a recommendation. Your name, age, gender, religion and family details are removed first. A person at {company.name} always makes the decision.</p>
                  <label className="mt-3 flex items-start gap-2"><input type="radio" name="consent" value="yes" required className="mt-0.5 accent-ink" /> Yes, you may</label>
                  <label className="mt-1.5 flex items-start gap-2"><input type="radio" name="consent" value="no" className="mt-0.5 accent-ink" /> No. Keep my name only, and do not screen me</label>
                </fieldset>
                <label className="label">CV<input name="cv" type="file" accept=".pdf,.docx" className="field mt-1 font-normal file:mr-3 file:rounded-md file:border-0 file:bg-paper file:px-2.5 file:py-1 file:text-sm file:font-medium" /><span className="hint">PDF or Word, up to 5 MB. Not needed if you chose No.</span></label>
                <div className="pt-1 [&>button]:h-11 [&>button]:w-full"><Submit busy="Sending…">Send application</Submit></div>
              </ActionForm>
            )}
          </section>
        </div>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-5 py-6 text-sm text-muted sm:px-8">
          <Mark className="size-5" /> Hiring with <Link href="/" className="font-medium text-ink hover:underline">HireDesk</Link>
        </div>
      </footer>
    </div>
  );
}
