import { describe, expect, it } from "vitest";
import { checkJobDraft, findUnfairTerms } from "@/lib/rules/jd";

const good = {
  title: "Store Manager", location: "Bengaluru",
  jd_text: "Run our Indiranagar store: open and close, manage stock, and lead a team of eight people every day.",
  must_haves: ["2+ years running a store or similar"],
  criteria: [
    { name: "Store operations", description: "Stock, cash", weight: 40 },
    { name: "Team leadership", description: "Rosters", weight: 35 },
    { name: "Customer service", description: "Complaints", weight: 25 },
  ],
};

describe("findUnfairTerms", () => {
  it.each([
    ["Looking for a young and energetic manager", ["young", "energetic"]],
    ["Male candidates preferred", ["male"]],
    ["Age 25-35 only", ["age 25-35"]],
    ["Unmarried, Hindu", ["unmarried", "hindu"]],
    ["Must be a native English speaker", ["native english speaker"]],
    ["He will manage the store", ["he"]],
  ])("finds unfair terms in: %s", (text, terms) => expect(findUnfairTerms(text)).toEqual(terms));

  it("allows an equal-opportunity statement and ordinary wording", () => {
    expect(findUnfairTerms("We hire regardless of age, gender, religion or caste. Manage the store and package orders.")).toEqual([]);
  });
});

describe("checkJobDraft", () => {
  it("accepts a fair draft and numbers the criteria", () => {
    const r = checkJobDraft(good);
    expect(r.ok && r.value.criteria.map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
  });
  it("refuses weights that do not add up to 100", () => {
    const r = checkJobDraft({ ...good, criteria: good.criteria.map((c) => ({ ...c, weight: 30 })) });
    expect(!r.ok && r.errors.join()).toMatch(/add up to 90/);
  });
  it("refuses unfair terms anywhere, including the rubric", () => {
    const r = checkJobDraft({ ...good, must_haves: ["Young graduate"] });
    expect(!r.ok && r.errors.join()).toMatch(/young/);
  });
  it("refuses too few or too many criteria", () => {
    expect(checkJobDraft({ ...good, criteria: [{ name: "All", description: "", weight: 100 }] }).ok).toBe(false);
  });
});
