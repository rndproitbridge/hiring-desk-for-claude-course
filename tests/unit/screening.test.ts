import { describe, expect, it } from "vitest";
import { checkScreening, type ScreeningDraft } from "@/lib/rules/screening";

const rubric = {
  mustHaves: ["2+ years running a store"],
  criteria: [
    { id: "c1", name: "Store operations", description: "", weight: 50 },
    { id: "c2", name: "Team leadership", description: "", weight: 30 },
    { id: "c3", name: "Customer service", description: "", weight: 20 },
  ],
};
const cv = "Front office manager at Hotel Sapphire for 5 years.\nLed a shift team of 14.\nHandled daily cash of 4 lakh and guest complaints.";

const draft = (over: Partial<ScreeningDraft> = {}): ScreeningDraft => ({
  recommendation: "shortlist",
  summary: "Strong match.",
  criteria: [
    { id: "c1", score: 4, quote: "Handled daily cash of 4 lakh", reason: "Cash handling" },
    { id: "c2", score: 5, quote: "Led a shift team of 14", reason: "Leads people" },
    { id: "c3", score: 5, quote: "guest complaints", reason: "Service" },
  ],
  must_haves: [{ text: "2+ years running a store", met: true, quote: "Front office manager at Hotel Sapphire for 5 years" }],
  transferable: null,
  ...over,
});

describe("checkScreening", () => {
  it("accepts a complete draft and works out the weighted score itself", () => {
    const r = checkScreening(draft(), rubric, cv);
    expect(r.ok && r.value.score).toBe(90); // 4/5*50 + 5/5*30 + 5/5*20
    expect(r.ok && r.value.recommendation).toBe("shortlist");
  });

  it("holds a hotel manager instead of rejecting them", () => {
    const r = checkScreening(draft({
      recommendation: "reject",
      must_haves: [{ text: "2+ years running a store", met: false, quote: null }],
      transferable: { reason: "Ran shifts, cash and complaints in a hotel", quote: "Front office manager at Hotel Sapphire" },
    }), rubric, cv);
    expect(r).toMatchObject({ ok: true, value: { recommendation: "hold", aiRecommendation: "reject" } });
    expect(r.ok && r.value.overrideReason).toMatch(/relevant experience/i);
  });

  it("allows a reject when nothing transfers", () => {
    const r = checkScreening(draft({
      recommendation: "reject", must_haves: [{ text: "2+ years running a store", met: false, quote: null }],
    }), rubric, cv);
    expect(r).toMatchObject({ ok: true, value: { recommendation: "reject", overrideReason: null } });
  });

  it("holds a shortlist that misses a must-have", () => {
    const r = checkScreening(draft({ must_haves: [{ text: "2+ years running a store", met: false, quote: null }] }), rubric, cv);
    expect(r).toMatchObject({ ok: true, value: { recommendation: "hold", aiRecommendation: "shortlist" } });
  });

  it.each<[string, Partial<ScreeningDraft>, RegExp]>([
    ["an invented quote", { criteria: [{ ...draft().criteria[0], quote: "Ran 40 stores" }, ...draft().criteria.slice(1)] }, /c1.*not in the CV/i],
    ["a score with no quote", { criteria: [{ ...draft().criteria[0], quote: null }, ...draft().criteria.slice(1)] }, /c1.*needs a quote/i],
    ["a missing criterion", { criteria: draft().criteria.slice(1) }, /c1/],
    ["a made-up criterion", { criteria: [...draft().criteria, { id: "c9", score: 5, quote: "guest complaints", reason: "" }] }, /c9/],
    ["a must-have said to be met with no proof", { must_haves: [{ text: "2+ years running a store", met: true, quote: null }] }, /needs a quote/i],
  ])("sends back %s", (_, over, message) => {
    const r = checkScreening(draft(over), rubric, cv);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.join("\n")).toMatch(message);
  });

  it("counts a criterion with no evidence as zero", () => {
    const r = checkScreening(draft({ criteria: [{ id: "c1", score: null, quote: null, reason: "Not shown" }, ...draft().criteria.slice(1)] }), rubric, cv);
    expect(r.ok && r.value.score).toBe(50);
  });
});
