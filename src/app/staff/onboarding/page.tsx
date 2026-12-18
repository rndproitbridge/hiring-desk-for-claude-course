import Link from "next/link";
import { ActionForm, Submit } from "@/components/action-form";
import { Live } from "@/components/live";
import { UserRoundCheck } from "lucide-react";
import { Avatar, Empty, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { longDate } from "@/lib/rules/offer";
import { userClient } from "@/lib/supabase/server";
import { sendReminders } from "./actions";

export const metadata = { title: "Onboarding" };

export default async function OnboardingPage() {
  const me = await requireStaff("hr_admin");
  const { data } = await (await userClient()).from("applications").select("id, stage, candidates(full_name), jobs(title), onboarding(start_date), onboarding_items(status)")
    .eq("company_id", me.company.id).in("stage", ["onboarding", "joined"]).order("stage");
  const rows = (data ?? []) as unknown as { id: string; stage: string; candidates: { full_name: string }; jobs: { title: string }; onboarding: { start_date: string }; onboarding_items: { status: string }[] }[];
  return (
    <div className="max-w-4xl">
      <PageHeader title="Onboarding" help="People who accepted an offer. The Onboarding Buddy answers their questions; you check their documents.">
        <ActionForm action={sendReminders}><Submit kind="quiet" busy="Checking…">Check onboarding and send reminders</Submit></ActionForm>
      </PageHeader>
      {rows.length ? (
        <ul className="panel divide-y divide-line overflow-hidden">{rows.map((r) => {
          const count = (s: string) => r.onboarding_items.filter((i) => i.status === s).length;
          const done = count("done"), total = Math.max(1, r.onboarding_items.length);
          return (
            <li key={r.id}><Link href={`/staff/onboarding/${r.id}`} className="grid items-center gap-x-6 gap-y-2 px-5 py-4 hover:bg-paper/50 sm:grid-cols-[1fr_auto_11rem]">
              <span className="flex items-center gap-3"><Avatar name={r.candidates.full_name} /><span><span className="font-medium">{r.candidates.full_name}</span><span className="block text-sm text-muted">{r.jobs.title}, starts {longDate(r.onboarding.start_date)}</span></span></span>
              <span>{count("submitted") > 0 && <span className="chip bg-human-soft text-human">{count("submitted")} to check</span>}</span>
              {r.stage === "joined" ? <span className="chip w-fit bg-good-soft text-good">Joined</span> : (
                <span className="text-sm tabular-nums"><span className="text-muted">{done} of {r.onboarding_items.length} done</span>
                  <span className="mt-1.5 block h-1.5 rounded-full bg-paper"><span className="block h-1.5 rounded-full bg-good" style={{ width: `${(done / total) * 100}%` }} /></span></span>
              )}
            </Link></li>
          );
        })}</ul>
      ) : <Empty icon={<UserRoundCheck className="size-5" />} title="Nobody is onboarding yet">People appear here when they accept an offer.</Empty>}
      <Live tables={[{ table: "onboarding_items", filter: `company_id=eq.${me.company.id}` }, { table: "applications", filter: `company_id=eq.${me.company.id}` }]} />
    </div>
  );
}
