import { beforeAll, describe, expect, it } from "vitest";
import { MOVES, STAGES, type Move } from "@/lib/rules/stages";
import {
  admin, advance, apply, currentInterview, good, makeCandidate, makeCompany, move, ok, runInterview, screeningRow, stageOf, type Company,
} from "./world";

let co: Company;
beforeAll(async () => { co = await makeCompany(); });

const at = async (stage: Parameters<typeof advance>[3]) => {
  const candidate = await makeCandidate();
  const id = await apply(co, candidate);
  await advance(co, candidate, id, stage);
  return { candidate, id };
};
const lastLog = async (id: string) =>
  (await co.hr.from("audit_log").select("*").eq("application_id", id).order("id", { ascending: false }).limit(1).single()).data!;

describe("stage rules", () => {
  it("the code and the database hold the same table", async () => {
    const { data } = await admin.from("stage_moves").select("*");
    const line = (m: Move) => [m.from, m.to, m.actor, m.gate ?? null, m.decision ?? null].join(" ");
    expect(data!.map((r) => [r.from_stage, r.to_stage, r.actor, r.gate, r.decision ?? null].map((v) => v ?? "").join(" ")).sort())
      .toEqual(MOVES.map((m) => line(m)).sort());
  });

  it("refuses the AI at Gate 1, changes nothing, and logs the attempt", async () => {
    const { id } = await at("screened");
    for (const to of STAGES.filter((s) => s !== "screened")) {
      expect((await move(co.ai, id, to)).data).toEqual({ ok: false, reason: "not_allowed" });
    }
    expect(await stageOf(id)).toBe("screened");
    expect(await lastLog(id)).toMatchObject({ actor_kind: "ai", action: "stage.refused", before: { stage: "screened" } });
  });

  it("refuses hiring managers and candidates at every gate", async () => {
    const { id, candidate } = await at("screened");
    expect((await move(co.manager, id, "interview_invited")).data).toMatchObject({ ok: false });
    expect((await move(candidate.client, id, "interview_invited")).data).toMatchObject({ ok: false });
  });

  it("records who decided, when, and the stage before and after", async () => {
    const { id } = await at("screened");
    good(await move(co.hr, id, "interview_invited", "Strong on stock"));
    const { data: d } = await co.hr.from("decisions").select("*").eq("application_id", id).single();
    expect(d).toMatchObject({ gate: 1, decision: "approve", decided_by: co.hrMemberId, note: "Strong on stock" });
    expect(await lastLog(id)).toMatchObject({
      actor_kind: "user", action: "stage.changed", before: { stage: "screened" }, after: { stage: "interview_invited", gate: 1, decision: "approve" },
    });
  });

  it("two people clicking Approve at once record one decision", async () => {
    const { id } = await at("screened");
    const results = await Promise.all([move(co.hr, id, "interview_invited"), move(co.hr, id, "interview_invited")]);
    expect(results.filter((r) => r.data?.ok)).toHaveLength(1);
  });

  it("no offer without Gate 2", async () => {
    const { id } = await at("interview_invited");
    expect((await move(co.hr, id, "offer_drafted")).data).toMatchObject({ ok: false });
    expect((await co.hr.from("offers").insert({ application_id: id, company_id: co.id, annual_salary: 1, joining_date: "2027-01-01" })).error).toBeTruthy();
  });
});

describe("applying", () => {
  it("without consent: no CV can be stored, and it cannot be screened", async () => {
    const c = await makeCandidate();
    const id = await apply(co, c, { consent: false });
    const upload = await c.client.storage.from("cvs").upload(`${co.id}/${id}/cv.pdf`, new Blob(["%PDF"], { type: "application/pdf" }));
    expect(upload.error).toBeTruthy();
    expect((await co.ai.rpc("save_cv", { p_application: id, p_path: `${co.id}/${id}/cv.pdf`, p_original: "x", p_redacted: "x", p_removed: [], p_flags: [] })).data)
      .toEqual({ ok: false, reason: "no_consent" });
    expect((await move(co.ai, id, "screened")).data).toEqual({ ok: false, reason: "no_consent" });
  });

  it("applying twice keeps one candidate and one application", async () => {
    const c = await makeCandidate();
    const id = await apply(co, c);
    const again = await c.client.rpc("submit_application", { p_job: co.jobId, p_full_name: "Priya N", p_phone: "1", p_consent: true });
    expect(again.data).toEqual({ ok: false, reason: "already_applied", application_id: id });
    expect((await admin.from("candidates").select("id").eq("user_id", c.userId)).data).toHaveLength(1);
  });

  it("staff cannot apply, and a closed job takes no applications", async () => {
    const args = { p_job: co.jobId, p_full_name: "HR", p_phone: "", p_consent: true };
    expect((await co.hr.rpc("submit_application", args)).data.reason).toBe("staff_account");
    const other = await makeCompany();
    ok(await other.hr.from("jobs").update({ status: "closed" }).eq("id", other.jobId));
    expect((await (await makeCandidate()).client.rpc("submit_application", { ...args, p_job: other.jobId })).data.reason).toBe("job_closed");
  });
});

describe("screening evidence, checked again by the database", () => {
  const save = async (over: object) => {
    const id = await apply(co, await makeCandidate());
    return (await co.ai.from("screenings").insert(screeningRow(co, id, over))).error?.message;
  };
  const criteria = (quote: string | null) => [{ id: "c1", name: "Store operations", weight: 100, score: 5, quote, reason: "x" }];
  it("refuses an invented quote", async () => expect(await save({ criteria: criteria("Ran 40 stores") })).toMatch(/not found in the CV/));
  it("refuses a score with no quote", async () => expect(await save({ criteria: criteria(null) })).toMatch(/needs a quote/));
  it("refuses to reject someone with transferable experience", async () =>
    expect(await save({ recommendation: "reject", transferable: { reason: "x", quote: "Led a team of 12" } })).toMatch(/held for human review/));
});

describe("interview", () => {
  it("only its own candidate can start it, and only with consent", async () => {
    const { id, candidate } = await at("interview_invited");
    const i = (await currentInterview(id)).id;
    const stranger = await makeCandidate();
    expect((await stranger.client.rpc("start_interview", { p_interview: i, p_consent: true })).data.reason).toBe("not_found");
    expect((await stranger.client.from("interviews").select("*").eq("id", i)).data).toEqual([]);
    expect((await candidate.client.rpc("start_interview", { p_interview: i, p_consent: false })).data.reason).toBe("no_consent");
  });

  it("can be resumed by the same candidate, but not taken twice", async () => {
    const { id, candidate } = await at("interviewed");
    const i = (await currentInterview(id)).id;
    expect((await candidate.client.rpc("start_interview", { p_interview: i, p_consent: true })).data.reason).toBe("link_used");
  });

  it("asking for a human stops the AI, tells HR and leaves the stage alone", async () => {
    const { id, candidate } = await at("interview_invited");
    const i = await runInterview(co, candidate, id);
    good(await candidate.client.rpc("request_human_interview", { p_interview: i }));
    expect((await co.ai.rpc("save_ai_turn", { p_interview: i, p_question_no: 2, p_follow_up: false, p_text: "Next?" })).data.reason).toBe("interview_over");
    expect((await co.hr.from("notifications").select("message").eq("application_id", id).eq("audience", "hr")).data![0].message).toMatch(/human interview/);
    expect(await stageOf(id)).toBe("interview_invited");
    expect((await move(co.hr, id, "interviewed")).data.reason).toBe("notes_needed");
    good(await move(co.hr, id, "interviewed", "Met on Friday, strong on rosters"));
    const { data: hidden } = await candidate.client.from("interview_plans").select("human_notes");
    expect(hidden).toEqual([]);
  });

  it("clears notices that no longer matter when the candidate moves on", async () => {
    const candidate = await makeCandidate(), id = await apply(co, candidate);
    await advance(co, candidate, id, "offer_sent");
    const { data } = await candidate.client.from("notifications").select("message").is("read_at", null);
    expect(data!.map((n) => n.message)).toEqual(["You have an offer. Open it to read the letter."]);
  });

  it("HR cannot record a human interview the candidate never asked for", async () => {
    const { id } = await at("interview_invited");
    expect((await move(co.hr, id, "interviewed", "Skipping the interview")).data.reason).toBe("human_interview_not_requested");
  });

  it("takes no answers after 20 minutes", async () => {
    const { id, candidate } = await at("interview_invited");
    const i = (await currentInterview(id)).id;
    good(await candidate.client.rpc("start_interview", { p_interview: i, p_consent: true }));
    good(await co.ai.rpc("save_ai_turn", { p_interview: i, p_question_no: 1, p_follow_up: false, p_text: "Q1?" }));
    ok(await admin.from("interviews").update({ deadline: new Date(Date.now() - 1000).toISOString() }).eq("id", i));
    expect((await candidate.client.rpc("submit_interview_answer", { p_interview: i, p_text: "Late" })).data.reason).toBe("time_up");
    expect((await co.ai.rpc("save_ai_turn", { p_interview: i, p_question_no: 2, p_follow_up: false, p_text: "Q2?" })).data.reason).toBe("interview_over");
  });

  it("allows one follow-up per question, and never two AI messages in a row", async () => {
    const { id, candidate } = await at("interview_invited");
    const i = await runInterview(co, candidate, id);
    const ask = (p_question_no: number, p_follow_up: boolean) => co.ai.rpc("save_ai_turn", { p_interview: i, p_question_no, p_follow_up, p_text: "And?" });
    good(await ask(1, true));
    expect((await ask(2, false)).data.reason).toBe("waiting_for_candidate");
    good(await candidate.client.rpc("submit_interview_answer", { p_interview: i, p_text: "More detail" }));
    expect((await ask(1, true)).data.reason).toBe("too_many_questions");
    expect((await ask(8, false)).data.reason).toBe("too_many_questions");
  });

  it("refuses a score whose quote the candidate never said", async () => {
    const { id, candidate } = await at("interview_invited");
    const i = await runInterview(co, candidate, id);
    const score = (quote: string | null) => co.ai.from("interview_scores").insert({
      interview_id: i, company_id: co.id, criterion_id: "c2", criterion_name: "x", weight: 35, score: 5, quote, reason: "x",
    });
    expect((await score("I am the best")).error?.message).toMatch(/not found/);
    expect((await score("How do you plan stock?")).error?.message).toMatch(/not found/); // the AI's own words do not count
    expect((await score(null)).error).toBeTruthy();
  });

  it("a new link cancels the old one", async () => {
    const { id, candidate } = await at("interview_invited");
    const old = (await currentInterview(id)).id;
    good(await co.hr.rpc("issue_interview", { p_application: id, p_token_hash: `new-${id}` }));
    expect((await candidate.client.rpc("start_interview", { p_interview: old, p_consent: true })).data.reason).toBe("link_used");
  });
});

describe("offer", () => {
  it("the AI can write the letter but not change the salary", async () => {
    const { id } = await at("offer_drafted");
    ok(await co.hr.from("offers").insert({ application_id: id, company_id: co.id, annual_salary: 600000, joining_date: "2027-01-11" }));
    expect((await co.ai.from("offers").update({ annual_salary: 900000 }).eq("application_id", id)).error?.message).toMatch(/Only HR/);
    expect((await move(co.hr, id, "offer_sent")).data.reason).toBe("no_letter");
  });

  it("a candidate cannot see a draft offer", async () => {
    const { id, candidate } = await at("offer_drafted");
    ok(await co.hr.from("offers").insert({ application_id: id, company_id: co.id, annual_salary: 600000, joining_date: "2027-01-11" }));
    expect((await candidate.client.from("offers").select("*")).data).toEqual([]);
  });

  it("accepting twice has no second effect", async () => {
    const { id, candidate } = await at("offer_sent");
    const results = await Promise.all([move(candidate.client, id, "onboarding"), move(candidate.client, id, "onboarding")]);
    expect(results.filter((r) => r.data?.ok)).toHaveLength(1);
    expect((await admin.from("onboarding_items").select("id").eq("application_id", id)).data).toHaveLength(7);
  });

  it("can be declined", async () => {
    const { id, candidate } = await at("offer_sent");
    good(await move(candidate.client, id, "offer_declined"));
    expect((await co.hr.from("offers").select("status").eq("application_id", id).single()).data!.status).toBe("declined");
  });
});

describe("onboarding", () => {
  it("documents wait for HR, signatures do not, and Joined needs everything done", async () => {
    const { id, candidate } = await at("onboarding");
    const { data: items } = await candidate.client.from("onboarding_items").select("*").order("position");
    const submit = (args: object) => candidate.client.rpc("submit_onboarding_item", args);
    const pan = items!.find((i) => i.title === "PAN card")!;
    const path = `${co.id}/${id}/pan.pdf`;
    expect((await submit({ p_item: pan.id, p_path: path, p_last4: "123F" })).data.reason).toBe("no_file");
    ok(await candidate.client.storage.from("onboarding").upload(path, new Blob(["%PDF"], { type: "application/pdf" })));
    expect((await submit({ p_item: pan.id, p_path: path, p_last4: "ABCDE1234F" })).data.reason).toBe("last4_needed"); // never the full number
    expect((await move(co.hr, id, "joined")).data.reason).toBe("checklist_incomplete");

    for (const item of items!) {
      const p = `${co.id}/${id}/${item.id}.pdf`;
      if (item.kind === "document") ok(await candidate.client.storage.from("onboarding").upload(p, new Blob(["%PDF"], { type: "application/pdf" })));
      good(await submit({ p_item: item.id, p_path: item.kind === "document" ? p : null, p_last4: item.needs_last4 ? "1234" : null, p_form: item.kind === "form" ? { name: "Ravi" } : null }));
      const { data: now } = await co.hr.from("onboarding_items").select("status").eq("id", item.id).single();
      expect(now!.status).toBe(["document", "form"].includes(item.kind) ? "submitted" : "done");
      if (now!.status === "submitted") good(await co.hr.rpc("review_onboarding_item", { p_item: item.id, p_accept: true }));
    }
    good(await move(co.hr, id, "joined"));
  });

  it("the Buddy can tick a task but not a document or a signature", async () => {
    const { id } = await at("onboarding");
    const { data: items } = await co.ai.from("onboarding_items").select("id, kind").eq("application_id", id);
    const mark = (kind: string) => co.ai.rpc("buddy_mark_item", { p_item: items!.find((i) => i.kind === kind)!.id });
    expect((await mark("document")).data.reason).toBe("needs_a_person");
    expect((await mark("policy")).data.reason).toBe("needs_a_person");
    good(await mark("task"));
  });

  it("joiner A cannot touch joiner B's checklist", async () => {
    const a = await at("onboarding"), b = await at("onboarding");
    const { data } = await admin.from("onboarding_items").select("id").eq("application_id", b.id).eq("kind", "policy").limit(1).single();
    expect((await a.candidate.client.rpc("submit_onboarding_item", { p_item: data!.id })).data.reason).toBe("not_found");
    expect((await a.candidate.client.from("onboarding_items").select("id").eq("application_id", b.id)).data).toEqual([]);
  });

  it("handbook search finds the right section and stays inside the company", async () => {
    const other = await makeCompany();
    ok(await co.hr.from("handbook_sections").insert({ company_id: co.id, title: "Annual leave", body: "You get 18 days of paid leave a year." }));
    const search = (c: Company, q: string) => c.ai.rpc("search_handbook", { p_company: co.id, p_query: q });
    expect((await search(co, "how many leaves do I get?")).data).toMatchObject([{ title: "Annual leave" }]);
    expect((await search(co, "parking")).data).toEqual([]);
    expect((await search(other, "leave")).data).toEqual([]);
  });
});

it("a candidate can withdraw, which also closes the interview", async () => {
  const { id, candidate } = await at("interview_invited");
  good(await move(candidate.client, id, "withdrawn"));
  expect((await admin.from("interviews").select("status").eq("application_id", id)).data).toEqual([{ status: "replaced" }]);
  expect((await move(co.hr, id, "interviewed", "still trying to proceed")).data.reason).toBe("not_allowed");
});
