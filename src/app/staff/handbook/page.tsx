import { ActionForm, Submit } from "@/components/action-form";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";
import { deleteSection, saveSection } from "./actions";

export const metadata = { title: "Handbook" };

export default async function HandbookPage() {
  const me = await requireStaff("hr_admin");
  const { data } = await (await userClient()).from("handbook_sections").select("id, title, body").eq("company_id", me.company.id).order("position");
  return (
    <div className="max-w-3xl">
      <PageHeader title="Handbook" help="The Onboarding Buddy answers from these sections and nothing else. If the answer is not here, it tells people to ask you." />
      <div className="panel divide-y divide-line overflow-hidden">
        {(data ?? []).map((s) => (
          <details key={s.id} className="group px-5 py-3.5 open:bg-paper/30"><summary className="font-medium">{s.title}</summary>
            <Fields id={s.id} title={s.title} body={s.body} />
            <form action={deleteSection.bind(null, s.id)} className="pb-2"><button className="text-sm text-bad hover:underline">Delete this section</button></form>
          </details>
        ))}
        <details className="px-5 py-3.5" key={`new-${data?.length}`}><summary className="font-medium">Add a section</summary><Fields id={null} /></details>
      </div>
    </div>
  );
}

const Fields = ({ id, title, body }: { id: string | null; title?: string; body?: string }) => (
  <ActionForm action={saveSection.bind(null, id)} className="space-y-3 py-3">
    <label className="block text-sm font-medium">Title<input name="title" required defaultValue={title} className="field mt-1 font-normal" /></label>
    <label className="block text-sm font-medium">Text<textarea name="body" required rows={6} defaultValue={body} className="field mt-1 font-normal" /></label>
    <Submit kind="quiet" busy="Saving…">Save section</Submit>
  </ActionForm>
);
