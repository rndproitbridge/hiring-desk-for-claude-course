import Link from "next/link";
import { Briefcase, MapPin, Plus } from "lucide-react";
import { Empty, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";

export const metadata = { title: "Jobs" };

const STATUS = { open: "bg-good-soft text-good", draft: "bg-paper text-muted", closed: "bg-paper text-muted" } as Record<string, string>;

export default async function JobsPage() {
  const me = await requireStaff();
  const { data: jobs } = await (await userClient()).from("jobs")
    .select("id, title, location, status, members(full_name), applications(count)").eq("company_id", me.company.id).order("created_at", { ascending: false });
  return (
    <div className="max-w-5xl">
      <PageHeader title="Jobs" help="Each job has a rubric. Once a job is published, every CV for it is scored against the same rubric.">
        {me.role === "hr_admin" && <Link href="/staff/jobs/new" className="btn btn-main"><Plus className="size-4" aria-hidden />New job</Link>}
      </PageHeader>
      {!jobs?.length ? (
        <Empty icon={<Briefcase className="size-5" />} title="No jobs yet">Start with a few rough notes. The JD Writer does the first draft and you edit it.</Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr><th className="px-5 py-2.5 font-medium">Job</th><th className="px-5 py-2.5 font-medium">Hiring manager</th><th className="px-5 py-2.5 text-right font-medium">Applied</th><th className="px-5 py-2.5 font-medium">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {jobs.map((j) => (
                <tr key={j.id} className="group relative hover:bg-paper/50">
                  <td className="px-5 py-3.5">
                    {/* The link covers the whole row */}
                    <Link href={`/staff/jobs/${j.id}`} className="font-medium after:absolute after:inset-0">{j.title}</Link>
                    {j.location && <span className="mt-0.5 flex items-center gap-1 text-xs text-muted"><MapPin className="size-3" aria-hidden />{j.location}</span>}
                  </td>
                  <td className="px-5 py-3.5 text-muted">{(j.members as unknown as { full_name: string } | null)?.full_name ?? "No one yet"}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{(j.applications as unknown as { count: number }[])[0].count}</td>
                  <td className="px-5 py-3.5"><span className={`chip capitalize ${STATUS[j.status]}`}>{j.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
