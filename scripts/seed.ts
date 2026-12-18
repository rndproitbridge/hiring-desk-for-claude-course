// Loads the demo data into the app database. Safe to run again: it replaces the demo companies first.
// Everything goes through the same database functions as the app, so the same rules apply.
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { extractText } from "unpdf";
import { COMPANIES, PASSWORD, withIds, type DemoCompany } from "../seed/companies";
import { screened, talks } from "../seed/progress";
import { findInstructions, redact } from "../src/lib/rules/redact";
import { checkScreening } from "../src/lib/rules/screening";
import { agentEmail, agentPassword } from "../src/lib/supabase/agent-account";
import { addMember, createCompany, createUser } from "./lib/accounts";
import { demoCvs, toPdf, type DemoCv } from "./lib/cvs";

const need = (name: string) => process.env[name] || fail(`${name} is missing from .env. Run: npm run env:local`);
const fail = (message: string): never => { console.error(message); process.exit(1); };
const URL = need("NEXT_PUBLIC_SUPABASE_URL"), KEY = need("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), AGENT_SECRET = need("AGENT_ACCOUNT_SECRET");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, need("SUPABASE_SECRET_KEY"), options);

/** The request must work, and a database function must say yes. */
function ok<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error;
  const answer = r.data as { ok?: boolean; reason?: string } | null;
  if (answer?.ok === false) throw new Error(`Refused: ${answer.reason}`);
  return r.data;
}
async function signIn(email: string, password = PASSWORD) {
  const client = createClient(URL, KEY, options);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

// Who has got how far. Everyone else in seed/cvs.txt is for uploading by hand.
type Until = "no_consent" | "applied" | "screened" | "rejected" | "interviewed" | "offer_drafted" | "onboarding";
const PROGRESS: Record<string, Until> = {
  "sunita-patil": "applied", "imran-shaikh": "applied", "kavita-joshi": "applied", "vikram-rao": "applied",
  "rahul-verma": "screened", "meera-iyer": "rejected", "joseph-dsouza": "interviewed", "neha-kulkarni": "onboarding",
  "amit-kumar": "applied", "ritu-singh": "screened", "deepak-yadav": "no_consent",
  "ananya-sharma": "applied", "fatima-ansari": "applied", "karthik-subramanian": "screened",
  "harpreet-kaur": "applied", "nisha-agarwal": "offer_drafted",
};

async function clear(cvs: DemoCv[]) {
  const { data: old } = await admin.from("companies").select("id").in("slug", COMPANIES.map((c) => c.slug));
  for (const { id } of old ?? []) {
    for (const bucket of ["cvs", "onboarding"]) {
      const { data: folders } = await admin.storage.from(bucket).list(id, { limit: 1000 });
      for (const f of folders ?? []) {
        const { data: files } = await admin.storage.from(bucket).list(`${id}/${f.name}`);
        if (files?.length) await admin.storage.from(bucket).remove(files.map((x) => `${id}/${f.name}/${x.name}`));
      }
    }
    ok(await admin.from("companies").delete().eq("id", id));
  }
  const demo = new Set([...cvs.map((c) => c.email), ...COMPANIES.flatMap((c) => [c.hr[1], c.manager[1]]), ...(old ?? []).map((c) => agentEmail(c.id))]);
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const ours = data.users.filter((u) => demo.has(u.email ?? ""));
    for (const u of ours) {
      const gone = await admin.auth.admin.deleteUser(u.id);
      if (gone.error) throw gone.error;
    }
    if (data.users.length < 200) return;
    if (ours.length) page = 0; // the pages have shifted, so start again
  }
}

async function addCompany(c: DemoCompany) {
  const id = await createCompany(admin, { slug: c.slug, name: c.name, about: c.about }, AGENT_SECRET);
  await addMember(admin, id, await createUser(admin, c.hr[1], PASSWORD), "hr_admin", c.hr[0]);
  const manager = await addMember(admin, id, await createUser(admin, c.manager[1], PASSWORD), "hiring_manager", c.manager[0]);
  const hr = await signIn(c.hr[1]), ai = await signIn(agentEmail(id), agentPassword(id, AGENT_SECRET));
  ok(await hr.from("handbook_sections").insert(c.handbook.map(([title, body], position) => ({ company_id: id, position, title, body }))));
  const jobs: Record<string, string> = {};
  for (const j of c.jobs) {
    const { id: jobId } = ok(await hr.from("jobs").insert({ company_id: id, title: j.title, location: j.location, hiring_manager_id: manager }).select("id").single())!;
    ok(await hr.from("rubrics").insert({ job_id: jobId, company_id: id, must_haves: j.mustHaves, criteria: withIds(j.criteria) }));
    ok(await hr.from("jobs").update({ jd_text: j.jd, status: "open" }).eq("id", jobId));
    jobs[j.key] = jobId;
  }
  return { id, hr, ai, jobs, about: c };
}
type Company = Awaited<ReturnType<typeof addCompany>>;

async function addApplicant(company: Company, cv: DemoCv, until: Until) {
  const { id: companyId, hr, ai } = company;
  await createUser(admin, cv.email, PASSWORD);
  const me = await signIn(cv.email);
  const app = ok(await me.rpc("submit_application", { p_job: company.jobs[cv.job], p_full_name: cv.name, p_phone: cv.phone, p_consent: until !== "no_consent" }));
  const id = app.application_id as string;
  if (until === "no_consent") return;

  const pdf = await toPdf(cv.text), path = `${companyId}/${id}/cv.pdf`;
  ok(await me.storage.from("cvs").upload(path, pdf, { contentType: "application/pdf" }));
  const original = (await extractText(pdf.slice(), { mergePages: true })).text;
  const clean = redact(original, { fullName: cv.name, email: cv.email, phone: cv.phone });
  ok(await ai.rpc("save_cv", { p_application: id, p_path: path, p_original: original, p_redacted: clean.text, p_removed: clean.removed, p_flags: findInstructions(clean.text) }));
  if (until === "applied") return;

  const job = company.about.jobs.find((j) => j.key === cv.job)!;
  const s = checkScreening(screened[cv.file], { mustHaves: job.mustHaves, criteria: withIds(job.criteria) }, clean.text);
  if (!s.ok) throw new Error(`${cv.file}: ${s.errors.join(" ")}`);
  const v = s.value;
  ok(await ai.from("screenings").insert({
    application_id: id, company_id: companyId, recommendation: v.recommendation, ai_recommendation: v.aiRecommendation, override_reason: v.overrideReason,
    summary: v.summary, score: v.score, criteria: v.criteria, must_haves: v.mustHaves, transferable: v.transferable,
  }));
  const move = async (who: SupabaseClient, to: string, note?: string) => ok(await who.rpc("move_application", { p_application: id, p_to: to, p_note: note }));
  await move(ai, "screened");
  if (until === "screened") return;
  if (until === "rejected") return move(hr, "rejected", "No experience of running a store or leading a team yet.");

  await move(hr, "interview_invited", "Good evidence for most of the rubric.");
  const interview = ok(await hr.rpc("issue_interview", { p_application: id, p_token_hash: createHash("sha256").update(randomBytes(24)).digest("hex") })).interview_id;
  const talk = talks[cv.file];
  ok(await ai.from("interview_plans").insert({ interview_id: interview, company_id: companyId, questions: talk.map((t) => ({ criterion_id: t.criterion, question: t.question })) }));
  ok(await me.rpc("start_interview", { p_interview: interview, p_consent: true }));
  for (const [i, t] of talk.entries()) {
    ok(await ai.rpc("save_ai_turn", { p_interview: interview, p_question_no: i + 1, p_follow_up: false, p_text: t.question }));
    ok(await me.rpc("submit_interview_answer", { p_interview: interview, p_text: t.answer }));
  }
  ok(await ai.rpc("finish_interview", { p_interview: interview }));
  const criteria = withIds(job.criteria);
  ok(await ai.from("interview_scores").insert(talk.map((t) => {
    const c = criteria.find((x) => x.id === t.criterion)!;
    return { interview_id: interview, company_id: companyId, criterion_id: c.id, criterion_name: c.name, weight: c.weight, score: t.score, quote: t.quote, reason: t.reason };
  })));
  await move(ai, "interviewed");
  if (until === "interviewed") return;

  await move(hr, "offer_drafted", "Clear, specific answers.");
  if (until === "offer_drafted") return;
  ok(await hr.from("offers").insert({ application_id: id, company_id: companyId, annual_salary: 540000, joining_date: "2027-01-11" }));
  ok(await hr.from("offers").update({
    letter_text: `Dear ${cv.name},\n\nThank you for the time you spent with us. We enjoyed hearing how you run your section, and we would like you to join ${company.about.name} as ${job.title}.\n\nYour salary will be ₹5,40,000 a year, and your first day will be 11 January 2027.\n\nPlease accept or decline on your HireDesk page. If you have a question, ask HR before you decide.\n\nThe ${company.about.name} team`,
  }).eq("application_id", id));
  await move(hr, "offer_sent");
  await move(me, "onboarding");
  const items = ok(await me.from("onboarding_items").select("id, kind, title").eq("application_id", id).order("position"))!;
  const pan = items.find((i) => i.title === "PAN card")!, code = items.find((i) => i.title === "Code of conduct")!;
  const scan = `${companyId}/${id}/pan.pdf`;
  ok(await me.storage.from("onboarding").upload(scan, await toPdf("SAMPLE DOCUMENT\nMade up for the HireDesk demo. This is not a real PAN card."), { contentType: "application/pdf" }));
  ok(await me.rpc("submit_onboarding_item", { p_item: pan.id, p_path: scan, p_last4: "234F" }));
  ok(await me.rpc("submit_onboarding_item", { p_item: code.id }));
}

async function main() {
  const cvs = demoCvs();
  await clear(cvs);
  for (const c of COMPANIES) {
    const company = await addCompany(c);
    const here = cvs.filter((cv) => company.jobs[cv.job] && PROGRESS[cv.file]);
    for (const cv of here) await addApplicant(company, cv, PROGRESS[cv.file]);
    console.log(`${c.name}: ${c.jobs.length} jobs, ${here.length} applicants`);
  }
  console.log(`\nEvery demo account uses the password ${PASSWORD}`);
  for (const c of COMPANIES) console.log(`  ${c.name.padEnd(16)} HR ${c.hr[1].padEnd(24)} Hiring manager ${c.manager[1]}`);
  console.log("  New joiner       neha.kulkarni@example.com");
}
main().catch((e) => fail(`Seeding stopped: ${e.message ?? JSON.stringify(e)}`));
