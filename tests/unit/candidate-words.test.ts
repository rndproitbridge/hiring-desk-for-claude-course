import { describe, expect, it } from "vitest";
import { CANDIDATE_STATUS, CANDIDATE_STEPS, candidateStep } from "@/lib/rules/candidate-words";
import { BOARD_STAGES, gateAt, GATE_STAGES, STAGES } from "@/lib/rules/stages";

describe("what a candidate sees", () => {
  it("never shows that an offer is being drafted", () => {
    expect(candidateStep("offer_drafted")).toBe(candidateStep("interviewed"));
    expect(CANDIDATE_STATUS.offer_drafted).toEqual(CANDIDATE_STATUS.interviewed);
  });
  it("puts every open stage on the progress bar, in order", () => {
    const steps = BOARD_STAGES.map(candidateStep);
    for (const s of steps) expect(s).toBeGreaterThanOrEqual(0);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps.at(-1)).toBe(CANDIDATE_STEPS.length - 1);
  });
  it("has no progress step for a closed application", () => {
    for (const s of STAGES.filter((s) => !BOARD_STAGES.includes(s))) expect(candidateStep(s)).toBe(-1);
  });
});

describe("gates on screen", () => {
  it("knows which gate each waiting stage is at", () => {
    expect(GATE_STAGES.map(gateAt)).toEqual([1, 2, 3]);
    expect(gateAt("applied")).toBeUndefined();
  });
});
