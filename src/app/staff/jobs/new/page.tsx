import { ActionForm, Submit } from "@/components/action-form";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";
import { createJob } from "../actions";

export const metadata = { title: "New job" };

export default async function NewJobPage() {
  const me = await requireStaff("hr_admin");
  const { data: managers } = await (await userClient()).from("members").select("id, full_name").eq("company_id", me.company.id).eq("role", "hiring_manager");
  return (
    <div className="max-w-2xl">
      <PageHeader title="New job" back={{ href: "/staff/jobs", label: "Jobs" }} help="Write what you know, in any order. The JD Writer turns it into a job post and a scoring rubric. Nothing is published until you say so." />
      <ActionForm action={createJob} className="space-y-5">
        <label className="block text-sm font-medium">Job title
          <input name="title" required minLength={2} maxLength={120} placeholder="Store Manager" className="field mt-1 font-normal" />
        </label>
        <label className="block text-sm font-medium">Rough notes
          <textarea name="notes" required minLength={20} maxLength={5000} rows={7} className="field mt-1 font-normal" placeholder="Indiranagar store, 8 people. Stock, cash, rosters, complaints. 2+ years running a shop. 6 day week." />
          <span className="hint">Shift times, team size, what the person does every day, and what they must already know.</span>
        </label>
        <label className="block text-sm font-medium">Hiring manager
          <select name="manager" className="field mt-1 font-normal">
            <option value="">No one yet</option>
            {managers?.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-3 border-t border-line pt-5">
          <Submit kind="ai" busy="Starting…">Draft with the JD Writer</Submit>
          <span className="text-sm text-muted">Takes about a minute. You can watch it work.</span>
        </div>
      </ActionForm>
    </div>
  );
}
