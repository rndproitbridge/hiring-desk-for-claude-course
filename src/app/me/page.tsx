import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { CandidateProgress } from "@/components/candidate-progress";
import { Avatar, Empty } from "@/components/ui";
import { requireCandidate } from "@/lib/auth";
import { CANDIDATE_STATUS } from "@/lib/rules/candidate-words";
import type { Stage } from "@/lib/rules/stages";
import { userClient } from "@/lib/supabase/server";

export const metadata = { title: "My applications" };

export default async function MyApplicationsPage() {
  await requireCandidate();
  const { data } = await (await userClient()).from("applications").select("id, stage, jobs(title, companies(name))").order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as { id: string; stage: Stage; jobs: { title: string; companies: { name: string } } }[];
  return (
    <>
      <h1 className="text-3xl tracking-[-0.03em]">My applications</h1>
      <p className="mt-2 mb-8 text-muted">A person at each company makes every decision. You will see it here as soon as they do.</p>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map((a) => (
            <li key={a.id}><Link href={`/me/applications/${a.id}`} className="group block rounded-xl border border-line p-4 transition-colors hover:border-ink/25 hover:bg-paper/40 sm:p-5">
              <span className="flex items-center gap-3">
                <Avatar name={a.jobs.companies.name} />
                <span className="min-w-0 grow"><span className="block truncate font-medium">{a.jobs.title}</span><span className="block truncate text-sm text-muted">{a.jobs.companies.name}</span></span>
                <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
              <span className="mt-4 block text-sm font-medium">{CANDIDATE_STATUS[a.stage].title}</span>
              <span className="mt-2 block"><CandidateProgress stage={a.stage} compact /></span>
            </Link></li>
          ))}
        </ul>
      ) : <Empty icon={<Search className="size-5" />} title="You have not applied for anything yet"><Link href="/#jobs" className="link text-ink">See open jobs</Link></Empty>}
    </>
  );
}
