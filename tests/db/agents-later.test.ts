import { beforeAll, describe, expect, it } from "vitest";
import { continueInterview, finishInterview, planInterview, type InterviewContext } from "@/agents/interviewer";
import { fakeInterviewer } from "@/agents/interviewer/fake";
import { scripted } from "@/agents/model";
import { writeOffer } from "@/agents/offer_writer";
import { fakeOfferWriter } from "@/agents/offer_writer/fake";
import { answerJoiner } from "@/agents/onboarding_buddy";
import { fakeBuddy } from "@/agents/onboarding_buddy/fake";
import { ASK_HR } from "@/agents/onboarding_buddy/tools";
import { admin, advance, apply, currentInterview, good, makeCandidate, makeCompany, ok, stageOf, type Candidate, type Company } from "./world";

let co: Company;
beforeAll(async () => {
  co = await makeCompany();
  ok(await co.hr.from("handbook_sections").insert({ company_id: co.id, title: "Annual leave", body: "You get 18 days of paid leave a year." }));
});
const down = async () => { throw new Error("down"); };

async function invited() {
  const candidate = await makeCandidate();
  const applicationId = await apply(co, candidate);
  await advance(co, candidate, applicationId, "interview_invited");
  const interviewId = (await currentInterview(applicationId)).id;
  const c: InterviewContext = { db: co.ai, model: fakeInterviewer, companyId: co.id, applicationId, jobId: co.jobId, interviewId };
  expect((await planInterview(c)).ok).toBe(true);
  good(await candidate.client.rpc("start_interview", { p_interview: interviewId, p_consent: true }));
  return { candidate, c };
}
const turns = async (id: string) => (await admin.from("interview_turns").select("*").eq("interview_id", id).order("turn_no")).data!;
const answer = (candidate: Candidate, id: string, text: string) => candidate.client.rpc("submit_interview_answer", { p_interview: id, p_text: text });

describe("Interviewer", () => {
  it("runs a whole interview: says it is an AI, follows up once, scores as it goes, ends at Gate 2", async () => {
    const { candidate, c } = await invited();
    await continueInterview(c);
    expect((await turns(c.interviewId))[0].content).toMatch(/AI interviewer/);
    let scoredEarly = false;
    for (let n = 1; n <= 8 && (await currentInterview(c.applicationId)).status === "in_progress"; n++) {
      good(await answer(candidate, c.interviewId, `Answer ${n}: I planned the rosters two weeks ahead.`));
      await (await continueInterview(c))?.();
      const { count } = await co.hr.from("interview_scores").select("*", { count: "exact", head: true }).eq("interview_id", c.interviewId);
      if (count && (await stageOf(c.applicationId)) === "interview_invited") scoredEarly = true;
    }
    const all = await turns(c.interviewId);
    expect(all.filter((t) => t.speaker === "ai")).toHaveLength(6); // 5 questions and 1 follow-up
    expect(scoredEarly).toBe(true);
    expect(await stageOf(c.applicationId)).toBe("interviewed");
    const { data: scores } = await co.hr.from("interview_scores").select("*").eq("interview_id", c.interviewId);
    expect(scores).toHaveLength(3);
    const said = all.filter((t) => t.speaker === "candidate").map((t) => t.content).join("\n");
    for (const s of scores!) expect(said).toContain(s.quote);
  });

  it("asking twice at once sends one question", async () => {
    const { c } = await invited();
    await Promise.all([continueInterview(c), continueInterview(c)]);
    expect(await turns(c.interviewId)).toHaveLength(1);
  });

  it("carries on without a follow-up when Claude is down", async () => {
    const { candidate, c } = await invited();
    await continueInterview(c);
    good(await answer(candidate, c.interviewId, "I count stock on Mondays."));
    await continueInterview({ ...c, model: down });
    expect((await turns(c.interviewId)).at(-1)).toMatchObject({ speaker: "ai", question_no: 2, is_follow_up: false });
  });

  it("scores what was covered when time runs out, and can be finished again after a failure", async () => {
    const { candidate, c } = await invited();
    await continueInterview(c);
    good(await answer(candidate, c.interviewId, "I count stock on Mondays."));
    expect((await finishInterview({ ...c, model: down })).ok).toBe(false);
    expect(await stageOf(c.applicationId)).toBe("interview_invited");
    expect((await finishInterview(c)).ok).toBe(true);
    const { data } = await co.hr.from("interview_scores").select("criterion_id, score, reason").eq("interview_id", c.interviewId).order("criterion_id");
    expect(data!.map((s) => s.score)).toEqual([4, null, null]);
    expect(data![1].reason).toMatch(/ended before/);
  });
});

describe("Offer Writer", () => {
  const setup = async () => {
    const candidate = await makeCandidate(), applicationId = await apply(co, candidate);
    await advance(co, candidate, applicationId, "offer_drafted");
    ok(await co.hr.from("offers").insert({ application_id: applicationId, company_id: co.id, annual_salary: 620000, joining_date: "2027-01-11" }));
    const facts = { candidate: "Priya Nair", jobTitle: "Store Manager", company: "FreshMart", annualSalary: 620000, currency: "INR", joiningDate: "2027-01-11" };
    return { db: co.ai, companyId: co.id, applicationId, facts, about: "Shops" };
  };
  it("writes a letter with HR's exact figures, without ever seeing them", async () => {
    const o = await setup();
    const sent: unknown[] = [];
    expect((await writeOffer({ ...o, model: (r) => { sent.push(structuredClone(r)); return fakeOfferWriter(r); } })).ok).toBe(true);
    const { data } = await co.hr.from("offers").select("*").eq("application_id", o.applicationId).single();
    expect(data).toMatchObject({ status: "draft", letter_text: expect.stringContaining("₹6,20,000 a year") });
    expect(JSON.stringify(sent)).not.toMatch(/Priya|620000|6,20,000/);
  });
  it("never saves a letter with a figure the AI made up", async () => {
    const o = await setup();
    const model = scripted(() => [{ tool: "save_offer_letter", input: { letter: "Dear {{candidate}}, join {{company}} as {{job_title}} on {{joining_date}} for {{salary}} plus 2 lakh bonus." } }]);
    expect((await writeOffer({ ...o, model })).ok).toBe(false);
    expect((await co.hr.from("offers").select("letter_text").eq("application_id", o.applicationId).single()).data!.letter_text).toBe("");
  });
});

describe("Onboarding Buddy", () => {
  const ask = async (question: string, model = fakeBuddy) => {
    const candidate = await makeCandidate(), applicationId = await apply(co, candidate);
    await advance(co, candidate, applicationId, "onboarding");
    ok(await candidate.client.from("buddy_messages").insert({ company_id: co.id, application_id: applicationId, role: "user", content: question }));
    const r = await answerJoiner({ db: co.ai, model, companyId: co.id, applicationId });
    const { data } = await candidate.client.from("buddy_messages").select("*").eq("role", "assistant").single();
    return { r, reply: data!, applicationId };
  };
  it("answers from the handbook and says which section", async () => {
    expect((await ask("How much annual leave do I get?")).reply.citations).toMatchObject([{ title: "Annual leave" }]);
  });
  it("says ask HR when the handbook has nothing, whatever the AI wanted to say", async () => {
    expect((await ask("What is the dress code?")).reply.content).toBe(ASK_HR);
  });
  it("cannot cite a section it never read", async () => {
    const { r, reply } = await ask("Leave?", scripted(() => [{ tool: "save_reply", input: { source: "handbook", answer: "90 days!", section_ids: ["00000000-0000-0000-0000-000000000000"] } }]));
    expect(r.ok).toBe(false);
    expect(reply.content).not.toContain("90");
  });
  it("cannot tick someone else's checklist", async () => {
    const other = await ask("What is left to do on my checklist?");
    const { data } = await admin.from("onboarding_items").select("id").eq("application_id", other.applicationId).eq("kind", "task").single();
    await ask("Tick it", scripted(() => [{ tool: "mark_item", input: { item_id: data!.id } }]));
    expect((await admin.from("onboarding_items").select("status").eq("id", data!.id).single()).data!.status).toBe("pending");
  });
});
