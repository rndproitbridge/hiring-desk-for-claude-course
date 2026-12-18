import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { addMember, createCompany, createUser } from "../../scripts/lib/accounts";
import { agentEmail, agentPassword } from "@/lib/supabase/agent-account";

const need = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is missing. Run: npm run db:test:start && npm run env:local`);
  return v;
};
const URL = need("SUPABASE_TEST_URL");
const KEY = need("SUPABASE_TEST_PUBLISHABLE_KEY");
const SECRET = need("SUPABASE_TEST_SECRET_KEY");
if (URL === process.env.NEXT_PUBLIC_SUPABASE_URL) throw new Error("The tests must not use the app's database");

const AGENT_SECRET = "test-agent-secret";
const PASSWORD = "Test-password-1";
const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(URL, SECRET, options);
export const anon = createClient(URL, KEY, options);

export async function signIn(email: string, password = PASSWORD): Promise<SupabaseClient> {
  const client = createClient(URL, KEY, options);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

/** A company with one HR admin, two hiring managers, its AI agent and one open job. */
export async function makeCompany(name = "Test Co") {
  const tag = randomUUID().slice(0, 8);
  const id = await createCompany(admin, { name: `${name} ${tag}`, slug: `test-${tag}`, about: "Runs shops." }, AGENT_SECRET);
  const person = async (role: "hr_admin" | "hiring_manager", label: string) => {
    const email = `${label}-${tag}@test.example`;
    const memberId = await addMember(admin, id, await createUser(admin, email, PASSWORD), role, `${label} ${tag}`);
    return { memberId, client: await signIn(email) };
  };
  const hr = await person("hr_admin", "hr");
  const manager = await person("hiring_manager", "manager");
  const otherManager = await person("hiring_manager", "other");
  const ai = await signIn(agentEmail(id), agentPassword(id, AGENT_SECRET));
  const jobId = await makeJob(id, { managerId: manager.memberId });
  return { id, tag, hr: hr.client, hrMemberId: hr.memberId, manager: manager.client, otherManager: otherManager.client, ai, jobId };
}
export type Company = Awaited<ReturnType<typeof makeCompany>>;

export const RUBRIC = {
  must_haves: ["2+ years running a shop, branch or similar site"],
  criteria: [
    { id: "c1", name: "Store operations", description: "Stock and cash", weight: 40 },
    { id: "c2", name: "Team leadership", description: "Rosters", weight: 35 },
    { id: "c3", name: "Customer service", description: "Complaints", weight: 25 },
  ],
};

export async function makeJob(companyId: string, o: { managerId?: string; draft?: boolean } = {}) {
  const { data, error } = await admin.from("jobs").insert({
    company_id: companyId, title: "Store Manager", hiring_manager_id: o.managerId,
    jd_text: o.draft ? "" : "Run our store: open and close, manage stock and cash, and lead a team of eight people.",
  }).select("id").single();
  if (error) throw error;
  ok(await admin.from("job_notes").insert({ job_id: data.id, company_id: companyId, notes: "private notes" }));
  if (!o.draft) {
    ok(await admin.from("rubrics").insert({ job_id: data.id, company_id: companyId, ...RUBRIC }));
    ok(await admin.from("jobs").update({ status: "open" }).eq("id", data.id));
  }
  return data.id as string;
}

export async function makeCandidate() {
  const email = `cand-${randomUUID().slice(0, 8)}@test.example`;
  const userId = await createUser(admin, email, PASSWORD);
  return { email, userId, client: await signIn(email) };
}
export type Candidate = Awaited<ReturnType<typeof makeCandidate>>;

export const CV_TEXT = "Store manager at FreshMart for 5 years, 2 outlets.\nLed a team of 12 and built weekly rosters.\nSettled customer complaints within one day.";

/** Applies, with the CV saved the way the server does it. */
export async function apply(company: Company, candidate: Candidate, o: { consent?: boolean; cv?: string; flags?: string[]; jobId?: string } = {}) {
  const { data, error } = await candidate.client.rpc("submit_application", {
    p_job: o.jobId ?? company.jobId, p_full_name: "Priya Nair", p_phone: "9845012345", p_consent: o.consent ?? true,
  });
  if (error) throw error;
  if (!data.ok) throw new Error(data.reason);
  const id = data.application_id as string;
  if (o.consent !== false) {
    const path = `${company.id}/${id}/cv.pdf`;
    ok(await candidate.client.storage.from("cvs").upload(path, new Blob(["%PDF-1.4 test"], { type: "application/pdf" }), { contentType: "application/pdf" }));
    good(await company.ai.rpc("save_cv", {
      p_application: id, p_path: path, p_original: `Priya Nair\n${o.cv ?? CV_TEXT}`, p_redacted: `[removed]\n${o.cv ?? CV_TEXT}`,
      p_removed: [{ kind: "name", count: 1 }], p_flags: o.flags ?? [],
    }));
  }
  return id;
}

export const screeningRow = (company: Company, applicationId: string, over: object = {}) => ({
  application_id: applicationId, company_id: company.id, recommendation: "shortlist", ai_recommendation: "shortlist",
  summary: "Good match", score: 80,
  criteria: RUBRIC.criteria.map((c) => ({ ...c, score: 4, quote: "Store manager at FreshMart", reason: "Yes" })),
  must_haves: [{ text: RUBRIC.must_haves[0], met: true, quote: "Store manager at FreshMart for 5 years" }], transferable: null, ...over,
});

const hash = () => randomUUID().replaceAll("-", "");

/** Moves an application forward by doing each person's real part. */
export async function advance(company: Company, candidate: Candidate, id: string, to: "screened" | "interview_invited" | "interviewed" | "offer_drafted" | "offer_sent" | "onboarding") {
  const order = ["screened", "interview_invited", "interviewed", "offer_drafted", "offer_sent", "onboarding"];
  const steps: (() => Promise<unknown>)[] = [
    async () => { ok(await company.ai.from("screenings").insert(screeningRow(company, id))); good(await move(company.ai, id, "screened")); },
    async () => { good(await move(company.hr, id, "interview_invited")); good(await company.hr.rpc("issue_interview", { p_application: id, p_token_hash: hash() })); },
    async () => { const i = await runInterview(company, candidate, id); good(await finishInterview(company, i)); good(await move(company.ai, id, "interviewed")); },
    async () => good(await move(company.hr, id, "offer_drafted")),
    async () => {
      ok(await company.hr.from("offers").insert({ application_id: id, company_id: company.id, annual_salary: 600000, joining_date: "2027-01-11" }));
      ok(await company.ai.from("offers").update({ letter_text: "Dear Priya, we are happy to offer you the role of Store Manager at our company." }).eq("application_id", id));
      good(await move(company.hr, id, "offer_sent"));
    },
    async () => good(await move(candidate.client, id, "onboarding")),
  ];
  const { data } = await admin.from("applications").select("stage").eq("id", id).single();
  for (let n = order.indexOf(data!.stage) + 1; n <= order.indexOf(to); n++) await steps[n]();
}

export const move = (client: SupabaseClient, id: string, to: string, note?: string) =>
  client.rpc("move_application", { p_application: id, p_to: to, p_note: note });

export async function currentInterview(id: string) {
  const { data } = await admin.from("interviews").select("*").eq("application_id", id).neq("status", "replaced").single();
  return data as { id: string; status: string; token_hash: string };
}

export async function runInterview(company: Company, candidate: Candidate, applicationId: string) {
  const { id } = await currentInterview(applicationId);
  good(await candidate.client.rpc("start_interview", { p_interview: id, p_consent: true }));
  good(await company.ai.rpc("save_ai_turn", { p_interview: id, p_question_no: 1, p_follow_up: false, p_text: "How do you plan stock?" }));
  good(await candidate.client.rpc("submit_interview_answer", { p_interview: id, p_text: "I count fast movers every Monday." }));
  return id;
}
async function finishInterview(company: Company, interviewId: string) {
  const result = await company.ai.rpc("finish_interview", { p_interview: interviewId });
  ok(await company.ai.from("interview_scores").insert({
    interview_id: interviewId, company_id: company.id, criterion_id: "c1", criterion_name: "Store operations", weight: 40,
    score: 4, quote: "count fast movers every Monday", reason: "Has a routine",
  }));
  return result;
}

/** The request itself must work. */
export function ok<T extends { error: unknown }>(r: T): T {
  if (r.error) throw new Error(`Unexpected error: ${JSON.stringify(r.error)} ${String((r.error as Error).message ?? "")}`);
  return r;
}
/** The database function must say yes. */
export function good<T extends { error: unknown; data: { ok: boolean; reason?: string } | null }>(r: T): T {
  ok(r);
  if (!r.data?.ok) throw new Error(`Refused: ${r.data?.reason}`);
  return r;
}
export const stageOf = async (id: string) => (await admin.from("applications").select("stage").eq("id", id).single()).data!.stage as string;
