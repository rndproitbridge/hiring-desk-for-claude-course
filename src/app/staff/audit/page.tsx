import Link from "next/link";
import { describe, LOG_COLUMNS, when, type LogRow } from "@/components/timeline";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";

export const metadata = { title: "Audit log" };
const PAGE = 100;
const DOT = { user: "bg-human", ai: "bg-ai", candidate: "bg-ink", system: "bg-muted" };
const KINDS = [["", "Everyone"], ["user", "People"], ["ai", "AI"], ["candidate", "Candidates"]];

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ who?: string; before?: string }> }) {
  const me = await requireStaff("hr_admin");
  const { who = "", before } = await searchParams;
  let query = (await userClient()).from("audit_log").select(`${LOG_COLUMNS}, application_id`).eq("company_id", me.company.id).order("id", { ascending: false }).limit(PAGE);
  if (who) query = query.eq("actor_kind", who);
  if (before && /^\d+$/.test(before)) query = query.lt("id", before);
  const { data } = await query;
  const rows = (data ?? []) as unknown as (LogRow & { application_id: string | null })[];
  return (
    <div className="max-w-5xl">
      <PageHeader title="Audit log" help="Every recommendation, decision and refused attempt. Nobody can edit it, including you." />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-1.5">{KINDS.map(([k, label]) => <Link key={k} href={k ? `?who=${k}` : "?"} aria-current={who === k ? "true" : undefined} className="pill">{label}</Link>)}</nav>
      <div className="panel overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted"><tr><th className="px-4 py-2.5 font-medium">When</th><th className="px-4 py-2.5 font-medium">Who</th><th className="px-4 py-2.5 font-medium">What</th></tr></thead>
          <tbody className="divide-y divide-line">{rows.map((r) => (
            <tr key={r.id} className="hover:bg-paper/40"><td className="px-4 py-2.5 whitespace-nowrap text-muted tabular-nums">{when(r.created_at)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap"><span className="flex items-center gap-2"><span aria-hidden className={`size-2 rounded-full ${DOT[r.actor_kind]}`} /><span className={r.actor_kind === "ai" ? "text-ai" : r.actor_kind === "user" ? "text-human" : ""}>{r.actor_name}</span></span></td>
              <td className={`px-4 py-2.5 ${r.action === "stage.refused" ? "text-bad" : ""}`}>{r.application_id ? <Link className="hover:underline" href={`/staff/applications/${r.application_id}`}>{describe(r)}</Link> : describe(r)}</td></tr>
          ))}</tbody>
        </table>
        {!rows.length && <p className="px-4 py-6 text-sm text-muted">Nothing here yet. Every agent step and every decision will be listed here.</p>}
      </div>
      {rows.length === PAGE && <Link className="btn btn-quiet mt-4" href={`?${new URLSearchParams({ ...(who && { who }), before: String(rows.at(-1)!.id) })}`}>Older</Link>}
    </div>
  );
}
