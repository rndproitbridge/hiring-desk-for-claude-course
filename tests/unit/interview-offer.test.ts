import { describe, expect, it } from "vitest";
import { checkPlan, isUnfairQuestion, nextStep, readyToScore, type Turn } from "@/lib/rules/interview";
import { checkLetter, fillLetter, money } from "@/lib/rules/offer";

const criteria = ["c1", "c2", "c3"].map((id) => ({ id, name: id, description: "", weight: 30 }));
const q = (...ids: string[]) => ids.map((criterion_id) => ({ criterion_id, question: "Tell me about a busy day." }));
const turn = (speaker: "ai" | "candidate", question_no: number, is_follow_up = false): Turn => ({ turn_no: 1, speaker, question_no, is_follow_up, content: "x" });

describe("interview plan", () => {
  it("groups questions by criterion", () => {
    const r = checkPlan(q("c3", "c1", "c2", "c1", "c2"), criteria);
    expect(r.ok && r.value.map((x) => x.criterion_id)).toEqual(["c1", "c1", "c2", "c2", "c3"]);
  });
  it.each<[string, { criterion_id: string; question: string }[], RegExp]>([
    ["too few questions", q("c1", "c2", "c3"), /5 to 7/],
    ["a criterion nobody asks about", q("c1", "c1", "c2", "c2", "c1"), /c3.*no question/],
    ["a criterion outside the rubric", q("c1", "c2", "c3", "c1", "c9"), /c9/],
    ["a personal question", [...q("c1", "c2", "c3", "c1"), { criterion_id: "c2", question: "Who looks after your children?" }], /personal/],
  ])("sends back %s", (_, plan, message) => {
    const r = checkPlan(plan, criteria);
    expect(!r.ok && r.errors.join()).toMatch(message);
  });
  it("allows ordinary work questions", () => expect(isUnfairQuestion("How did you handle a customer who was angry with your team?")).toBe(false));
});

describe("running the interview", () => {
  it("asks, waits, considers one follow-up, then moves on and finishes", () => {
    expect(nextStep([], 5)).toEqual({ do: "ask", questionNo: 1 });
    expect(nextStep([turn("ai", 1)], 5)).toEqual({ do: "wait" });
    expect(nextStep([turn("candidate", 1)], 5)).toEqual({ do: "consider", questionNo: 1, canFollowUp: true });
    expect(nextStep([turn("candidate", 1, true)], 5)).toEqual({ do: "ask", questionNo: 2 });
    expect(nextStep([turn("candidate", 5, true)], 5)).toEqual({ do: "finish" });
  });
  it("scores a criterion only after its last question", () => {
    const plan = q("c1", "c1", "c2");
    expect([1, 2, 3].map((n) => readyToScore(plan, n))).toEqual([null, "c1", "c2"]);
  });
});

const facts = { candidate: "Priya Nair", jobTitle: "Store Manager", company: "FreshMart", annualSalary: 620000, currency: "INR", joiningDate: "2027-01-11" };
const template = "Dear {{candidate}}, we would like you to join {{company}} as {{job_title}} on {{joining_date}}. Your pay is {{salary}}.";

describe("offer letter", () => {
  it("fills in HR's figures exactly", () => {
    const r = fillLetter(template, facts);
    expect(r.ok && r.value).toBe("Dear Priya Nair, we would like you to join FreshMart as Store Manager on 11 January 2027. Your pay is ₹6,20,000 a year.");
    expect(r.ok && checkLetter(r.value, facts)).toEqual([]);
  });
  it.each([
    ["a made-up bonus", `${template} Plus a bonus of 50,000.`, /numbers/],
    ["a missing salary", template.replace("{{salary}}", "good"), /\{\{salary\}\}/],
    ["an unknown blank", `${template} {{bonus}}`, /only these blanks/],
  ])("sends back %s", (_, t, message) => {
    const r = fillLetter(t, facts);
    expect(!r.ok && r.errors.join()).toMatch(message);
  });
  it("stops a letter that no longer matches the figures", () => {
    const letter = `Dear Priya Nair, ${money(620000)} from 11 January 2027`;
    expect(checkLetter(letter, { ...facts, annualSalary: 700000 })).toHaveLength(1);
  });
});
