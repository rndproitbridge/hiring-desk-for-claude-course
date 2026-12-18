import { beforeAll, describe, expect, it } from "vitest";
import { admin, advance, anon, apply, currentInterview, makeCandidate, makeCompany, makeJob, ok, type Candidate, type Company } from "./world";

let a: Company, b: Company, candidate: Candidate, stranger: Candidate, app: string;

// Every table that holds company data, filled for company A before the tests look at it.
const TABLES = [
  "members", "job_notes", "rubrics", "candidates", "applications", "cv_texts", "cv_redactions", "agent_runs", "agent_steps",
  "screenings", "interviews", "interview_plans", "interview_turns", "interview_scores", "decisions", "offers", "onboarding",
  "onboarding_items", "handbook_sections", "buddy_messages", "notifications", "ml_scores", "audit_log",
];

beforeAll(async () => {
  [a, b, candidate, stranger] = await Promise.all([makeCompany("A"), makeCompany("B"), makeCandidate(), makeCandidate()]);
  app = await apply(a, candidate);
  await advance(a, candidate, app, "onboarding");
  const { data: run } = ok(await a.ai.from("agent_runs").insert({ company_id: a.id, agent: "screener", application_id: app }).select("id").single());
  ok(await a.ai.from("agent_steps").insert({ company_id: a.id, run_id: run!.id, step_no: 1, kind: "read", summary: "x" }));
  ok(await a.ai.from("interview_plans").insert({ company_id: a.id, interview_id: (await currentInterview(app)).id }));
  ok(await a.hr.from("handbook_sections").insert({ company_id: a.id, title: "Leave", body: "18 days a year" }));
  ok(await candidate.client.from("buddy_messages").insert({ company_id: a.id, application_id: app, role: "user", content: "Hi" }));
  ok(await admin.from("ml_scores").insert({ company_id: a.id, application_id: app, score: 0.5, model_version: "t" }));
});

describe("company B cannot see company A", () => {
  it("covers every table in the database", async () => {
    // If you add a table, add it to TABLES (or explain here why it is shared).
    const shared = ["companies", "jobs", "stage_moves"]; // companies and open jobs are public; stage_moves is reference data
    const schema = await fetch(`${process.env.SUPABASE_TEST_URL}/rest/v1/`, { headers: { apikey: process.env.SUPABASE_TEST_SECRET_KEY! } });
    expect(Object.keys((await schema.json()).definitions).sort()).toEqual([...TABLES, ...shared].sort());
    for (const t of TABLES) {
      const { count } = await admin.from(t).select("*", { count: "exact", head: true }).eq("company_id", a.id);
      expect(count, `${t} has no rows for company A, so this test proves nothing`).toBeGreaterThan(0);
    }
  });

  it.each(TABLES)("%s", async (table) => {
    for (const client of [b.hr, b.manager, b.ai, stranger.client]) {
      const { data } = await client.from(table).select("*").eq("company_id", a.id);
      expect(data ?? []).toEqual([]);
    }
    expect((await anon.from(table).select("*").limit(1)).data ?? []).toEqual([]);
  });

  it("jobs: drafts are hidden, open jobs are public on purpose", async () => {
    const draft = await makeJob(a.id, { draft: true });
    for (const client of [b.hr, stranger.client, anon]) {
      expect((await client.from("jobs").select("id").eq("id", draft)).data).toEqual([]);
      expect((await client.from("jobs").select("id").eq("id", a.jobId)).data).toHaveLength(1);
    }
  });

  it("company B's HR cannot act on company A's candidate", async () => {
    const { data } = await b.hr.rpc("move_application", { p_application: app, p_to: "joined" });
    expect(data).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("inside one company", () => {
  it("HR sees the application; the job's manager does too; another manager does not", async () => {
    const see = async (c: Company["hr"]) => (await c.from("applications").select("id").eq("id", app)).data!.length;
    expect([await see(a.hr), await see(a.manager), await see(a.otherManager)]).toEqual([1, 1, 0]);
  });

  it.each(["cv_texts", "offers", "onboarding", "onboarding_items", "buddy_messages"])("hiring managers cannot read %s", async (t) => {
    expect((await a.manager.from(t).select("*")).data).toEqual([]);
  });

  it.each(["cv_texts", "decisions", "audit_log"])("the AI agent cannot read %s", async (t) => {
    expect((await a.ai.from(t).select("*")).data).toEqual([]);
  });

  it("a candidate sees their own application, interview and offer", async () => {
    for (const t of ["applications", "interviews", "interview_turns", "offers", "onboarding_items", "handbook_sections"]) {
      expect((await candidate.client.from(t).select("*")).data!.length, t).toBeGreaterThan(0);
    }
  });

  it.each(["screenings", "interview_scores", "interview_plans", "rubrics", "job_notes", "cv_redactions", "cv_texts", "decisions", "agent_runs", "agent_steps", "audit_log", "ml_scores", "members"])(
    "a candidate cannot read %s", async (t) => {
      expect((await candidate.client.from(t).select("*")).data ?? []).toEqual([]);
    });
});

describe("direct writes from the browser are refused", () => {
  it("nobody can set a stage, not even HR", async () => {
    for (const c of [a.hr, a.ai, candidate.client]) {
      expect((await c.from("applications").update({ stage: "joined" }).eq("id", app)).error?.code).toBe("42501");
    }
  });
  it("nobody can write a decision or touch the audit log", async () => {
    expect((await a.hr.from("decisions").insert({ company_id: a.id, application_id: app, gate: 1, decision: "approve", decided_by: a.hrMemberId })).error).toBeTruthy();
    expect((await a.hr.from("audit_log").update({ action: "x" }).eq("application_id", app)).error).toBeTruthy();
    expect((await a.hr.from("audit_log").delete().eq("application_id", app)).error).toBeTruthy();
    expect((await admin.from("audit_log").update({ action: "x" }).eq("application_id", app)).error?.message).toMatch(/cannot be edited/);
  });
  it("a candidate cannot forge agent work", async () => {
    const i = (await currentInterview(app)).id;
    const c = candidate.client;
    expect((await c.from("interview_scores").insert({ interview_id: i, company_id: a.id, criterion_id: "c2", criterion_name: "x", weight: 35, score: 5, quote: "count fast movers", reason: "x" })).error).toBeTruthy();
    expect((await c.from("screenings").insert({ application_id: app, company_id: a.id, recommendation: "shortlist", ai_recommendation: "shortlist", summary: "x", score: 100, criteria: [], must_haves: [] })).error).toBeTruthy();
    expect((await c.from("buddy_messages").insert({ company_id: a.id, application_id: app, role: "assistant", content: "You get 90 days of leave" })).error).toBeTruthy();
    expect((await c.rpc("save_cv", { p_application: app, p_path: "x", p_original: "x", p_redacted: "x", p_removed: [], p_flags: [] })).data).toMatchObject({ ok: false });
    expect((await c.rpc("finish_interview", { p_interview: i })).data).toMatchObject({ ok: false });
  });
  it("internal functions cannot be called over the API", async () => {
    expect((await a.hr.schema("private" as "public").rpc("log", {})).error).toBeTruthy();
  });
  it("HR cannot write as the AI, and the AI cannot publish a job", async () => {
    expect((await a.hr.from("agent_runs").insert({ company_id: a.id, agent: "screener" })).error).toBeTruthy();
    const draft = await makeJob(a.id, { draft: true });
    expect((await a.ai.from("jobs").update({ status: "open" }).eq("id", draft)).error).toBeTruthy();
  });
  it("the rubric is frozen once a job is published", async () => {
    const { data } = await a.hr.from("rubrics").update({ must_haves: [] }).eq("job_id", a.jobId).select();
    expect(data).toEqual([]);
  });
});

describe("files", () => {
  const read = async (c: Company["hr"], bucket: string, path: string) => !(await c.storage.from(bucket).download(path)).error;

  it("a CV opens for HR, the job's manager and its owner only", async () => {
    const path = `${a.id}/${app}/cv.pdf`;
    expect(await read(a.hr, "cvs", path)).toBe(true);
    expect(await read(a.manager, "cvs", path)).toBe(true);
    expect(await read(candidate.client, "cvs", path)).toBe(true);
    for (const c of [stranger.client, b.hr, a.otherManager, a.ai, anon]) expect(await read(c, "cvs", path)).toBe(false);
  });

  it("an onboarding document opens for HR and its owner only", async () => {
    const path = `${a.id}/${app}/pan.pdf`;
    ok(await candidate.client.storage.from("onboarding").upload(path, new Blob(["%PDF"], { type: "application/pdf" }), { contentType: "application/pdf" }));
    expect(await read(a.hr, "onboarding", path)).toBe(true);
    expect(await read(candidate.client, "onboarding", path)).toBe(true);
    for (const c of [stranger.client, b.hr, a.manager, a.ai, anon]) expect(await read(c, "onboarding", path)).toBe(false);
  });

  it("nobody can upload into someone else's folder, replace a CV, or upload another file type", async () => {
    const pdf = () => new Blob(["%PDF"], { type: "application/pdf" });
    expect((await stranger.client.storage.from("onboarding").upload(`${a.id}/${app}/x.pdf`, pdf())).error).toBeTruthy();
    expect((await candidate.client.storage.from("cvs").upload(`${a.id}/${app}/cv2.pdf`, pdf())).error).toBeTruthy();
    expect((await candidate.client.storage.from("onboarding").upload(`${a.id}/${app}/x.html`, new Blob(["<script>"], { type: "text/html" }), { contentType: "text/html" })).error).toBeTruthy();
  });
});
