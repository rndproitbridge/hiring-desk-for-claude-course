import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Submit } from "@/components/action-form";
import { ActivityPanel, RUN_COLUMNS, type RunRow } from "@/components/activity-panel";
import { Live } from "@/components/live";
import { Check } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { longDate } from "@/lib/rules/offer";
import { userClient } from "@/lib/supabase/server";
import { markJoined, reviewItem, savePlan } from "../actions";

export const metadata = { title: "Onboarding" };

type Item = { id: string; kind: string; title: string; status: "pending" | "submitted" | "done"; document_path: string | null; last4: string | null; form_data: Record<string, string> | null };

export default async function JoinerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireStaff("hr_admin");
  const db = await userClient();
  const { data: a } = await db.from("applications").select("stage, candidates(full_name), jobs(title), onboarding(start_date, day1_plan)").eq("id", id).eq("company_id", me.company.id).maybeSingle();
  const plan = a?.onboarding as unknown as { start_date: string; day1_plan: string } | null;
  if (!a || !plan) notFound();
  const [{ data }, runs] = await Promise.all([
    db.from("onboarding_items").select("id, kind, title, status, document_path, last4, form_data").eq("application_id", id).order("position"),
    db.from("agent_runs").select(RUN_COLUMNS).eq("application_id", id).eq("agent", "onboarding_buddy").order("started_at", { ascending: false }).order("step_no", { referencedTable: "agent_steps" }).limit(5),
  ]);
  const items = (data ?? []) as Item[];
  const paths = items.flatMap((i) => i.document_path ?? []);
  const { data: links } = paths.length ? await db.storage.from("onboarding").createSignedUrls(paths, 300) : { data: [] };
  const left = items.filter((i) => i.status !== "done").length;
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem] xl:grid-cols-[1fr_24rem]">
      <div className="min-w-0 space-y-6">
        <PageHeader back={{ href: "/staff/onboarding", label: "Onboarding" }} title={(a.candidates as unknown as { full_name: string }).full_name}
          help={<>{(a.jobs as unknown as { title: string }).title}, starts {longDate(plan.start_date)}. <Link className="link" href={`/staff/applications/${id}`}>Application</Link></>} />
        <ul className="panel divide-y divide-line overflow-hidden">{items.map((i) => {
          const url = links?.find((l) => l.path === i.document_path)?.signedUrl;
          return (
            <li key={i.id} data-item={i.title} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 ${i.status === "submitted" ? "bg-human-soft/40" : ""}`}>
              <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-full ${i.status === "done" ? "bg-good text-white" : i.status === "submitted" ? "bg-human text-white" : "border border-line"}`}>{i.status === "done" && <Check className="size-3.5" strokeWidth={3} />}</span>
              <div className="grow"><p className="font-medium">{i.title}</p>
                <p className="text-sm text-muted tabular-nums">{{ pending: "Waiting for the joiner", submitted: "Ready for you to check", done: "Done" }[i.status]}{i.last4 && `, ending ${i.last4}`}{i.form_data && `, ${Object.values(i.form_data).join(", ")}`}</p></div>
              {url && <a href={url} target="_blank" rel="noreferrer" className="btn btn-quiet btn-sm">Open document</a>}
              {i.status === "submitted" && <><ActionForm action={reviewItem.bind(null, id, i.id, true)}><Submit kind="human" busy="Saving…">Accept</Submit></ActionForm><ActionForm action={reviewItem.bind(null, id, i.id, false)}><Submit kind="quiet" busy="Saving…">Ask again</Submit></ActionForm></>}
            </li>
          );
        })}</ul>
        {a.stage === "onboarding" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line px-4 py-3 text-sm"><p>{left ? `${left} item${left > 1 ? "s" : ""} left before they can join.` : "Everything is done."}</p>
            {!left && <ActionForm action={markJoined.bind(null, id)}><Submit kind="human" busy="Saving…">Mark as joined</Submit></ActionForm>}</div>
        )}
        <ActionForm action={savePlan.bind(null, id)} className="section space-y-3"><label className="block text-sm font-medium">Day-1 plan<textarea name="plan" rows={8} defaultValue={plan.day1_plan} className="field mt-1 font-normal" /></label><Submit kind="quiet" busy="Saving…">Save plan</Submit></ActionForm>
      </div>
      <ActivityPanel runs={(runs.data ?? []) as unknown as RunRow[]} teaching={me.company.teachingMode} filter={`application_id=eq.${id}`} empty="The Onboarding Buddy's steps appear here when the joiner asks something." />
      <Live tables={[{ table: "onboarding_items", filter: `application_id=eq.${id}` }]} />
    </div>
  );
}
