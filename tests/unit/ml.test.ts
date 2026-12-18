import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pairs = readFileSync("ml/data/pairs.csv", "utf8"), groups = readFileSync("ml/data/groups.csv", "utf8");
const report = JSON.parse(readFileSync("ml/report.json", "utf8"));

describe("ML data and report", () => {
  it("keeps the group out of everything the model reads", () => {
    expect(pairs.split("\n")[0]).toBe("id,job,cv,hr_label");
    expect(pairs).not.toMatch(/women/i);
    expect(readFileSync("ml/features.py", "utf8")).not.toMatch(/groups\.csv|row\.group|pairs\.group/);
    const b = new Set([...groups.matchAll(/^(p\d+),B$/gm)].map((m) => m[1]));
    const cvs = [...pairs.matchAll(/^"(p\d+)","\w+","([^"]*)"/gm)].map(([, id, cv]) => [b.has(id), cv.replaceAll("[removed]", " ")] as const);
    expect(cvs).toHaveLength(600);
    // After cleaning, both groups name the same colleges, so the college cannot give the group away
    const colleges = (group: boolean) => [...new Set(cvs.filter(([g]) => g === group).map(([, cv]) => cv.match(/Education:\s+(\w+ College)/)?.[1]))].sort();
    expect(colleges(true)).toEqual(colleges(false));
  });
  it("shows the planted problem, and a model that does better", () => {
    const by = (name: string) => report.methods.find((m: { name: string }) => m.name === name);
    expect(by("Keyword rule").ratio_high).toBeLessThan(0.8);
    expect(by("HR panel").ratio_low).toBeGreaterThan(0.8);
    expect(report.ship).toEqual({ beats_baseline: true, passes_bias_check: true });
  });
});
