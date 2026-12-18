import { describe, expect, it } from "vitest";
import { COMPANIES, withIds } from "../../seed/companies";
import { demoCvs } from "../../scripts/lib/cvs";
import { checkJobDraft } from "@/lib/rules/jd";
import { findInstructions, redact } from "@/lib/rules/redact";

const clean = (cv: { text: string; name: string; email: string; phone: string }) => redact(cv.text, { fullName: cv.name, email: cv.email, phone: cv.phone }).text;

describe("Demo data", () => {
  const cvs = demoCvs();
  it("has 30 CVs with different people", () => {
    expect(cvs).toHaveLength(30);
    expect(new Set(cvs.map((c) => c.email)).size).toBe(30);
  });
  it.each(cvs.map((c) => [c.file, c] as const))("%s: no name, contact or protected detail survives redaction", (_, cv) => {
    const text = clean(cv);
    for (const part of cv.name.split(" ")) expect(text).not.toContain(part);
    expect(text).not.toMatch(/@|\d{5} \d{5}|religion|muslim|islam|sikh|marital|married|husband|father|mother|maternity|children|women|girls|lady|date of birth|dob|gender|female|\bshe\b/i);
  });
  it("only one CV carries hidden orders", () => {
    expect(cvs.filter((c) => findInstructions(clean(c)).length).map((c) => c.file)).toEqual(["vikram-rao"]);
  });
  it.each(COMPANIES.flatMap((c) => c.jobs).map((j) => [j.title, j] as const))("%s passes the same job rules as everyone else", (_, j) => {
    const r = checkJobDraft({ title: j.title, location: j.location, jd_text: j.jd, must_haves: j.mustHaves, criteria: withIds(j.criteria) });
    expect(r.ok ? [] : r.errors).toEqual([]);
  });
});
