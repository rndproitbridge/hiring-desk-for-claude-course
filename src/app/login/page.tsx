import Link from "next/link";
import { Lock } from "lucide-react";
import { ActionForm, Submit } from "@/components/action-form";
import { Logo } from "@/components/ui";
import { signIn } from "./actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="grid min-h-dvh bg-card lg:grid-cols-2">
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <Logo />
        <div className="mx-auto my-auto w-full max-w-sm py-12">
          <h1 className="text-3xl tracking-[-0.03em]">Sign in</h1>
          <p className="mt-2 text-muted">{next?.startsWith("/i/") ? "Sign in with the email you applied with to start your interview." : "Staff and candidates sign in here."}</p>
          <ActionForm action={signIn} className="mt-8 space-y-4">
            <input type="hidden" name="next" value={next ?? ""} />
            <label className="label">Email
              <input name="email" type="email" required autoComplete="email" className="field mt-1 h-10 font-normal" />
            </label>
            <label className="label">Password
              <input name="password" type="password" required autoComplete="current-password" className="field mt-1 h-10 font-normal" />
            </label>
            <div className="pt-2 [&>button]:w-full [&>button]:h-10"><Submit busy="Signing in…">Sign in</Submit></div>
          </ActionForm>
          <p className="mt-8 border-t border-line pt-5 text-sm text-muted">Applying for a job? <Link href="/#jobs" className="link text-ink">Open the job</Link> and apply. You create your account there.</p>
        </div>
      </main>
      <aside className="hidden flex-col justify-between bg-paper p-10 lg:flex">
        <div className="max-w-md rounded-xl border border-human/35 bg-card shadow-[0_12px_32px_-16px_rgb(168_72_11/0.35)]" aria-hidden>
          <p className="gate-stripes flex items-center gap-2 rounded-t-xl px-4 py-1.5 text-xs font-semibold text-human"><Lock className="size-3" strokeWidth={2.5} />Gate 2: your decision</p>
          <div className="p-5">
            <p className="font-semibold">Make Rahul Verma an offer?</p>
            <p className="mt-1 text-sm text-muted">The Interviewer scored 6 answers. Every score quotes the answer it rests on.</p>
          </div>
        </div>
        <div className="max-w-md">
          <p className="text-2xl leading-snug font-semibold tracking-[-0.02em]">The AI does the reading and the writing. It waits for you at every gate.</p>
          <div className="mt-8 text-sm">
            <p className="font-medium">Demo accounts</p>
            <p className="mt-1 text-muted">Password <code className="rounded bg-card px-1.5 py-0.5 text-ink">Demo-pass-2026</code></p>
            <ul className="mt-3 space-y-1 text-muted">
              <li><span className="text-ink">hr@freshmart.example</span>, HR at FreshMart</li>
              <li><span className="text-ink">manager@freshmart.example</span>, hiring manager</li>
              <li><span className="text-ink">hr@nimbus.example</span>, HR at Nimbus</li>
            </ul>
          </div>
        </div>
      </aside>
    </div>
  );
}
