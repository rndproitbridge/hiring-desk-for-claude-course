import { describe, expect, it } from "vitest";
import { canMove, GATES, isOpen, MOVES, STAGES } from "@/lib/rules/stages";

describe("stage rules", () => {
  it("lets only HR through a gate", () => {
    for (const m of MOVES.filter((m) => m.gate)) expect(m.actor).toBe("hr_admin");
    expect(Object.keys(GATES)).toEqual(["1", "2", "3"]);
  });
  it.each(["ai_agent", "candidate", "hiring_manager"] as const)("refuses %s at every gate", (actor) => {
    expect(canMove("screened", "interview_invited", actor)).toBe(false);
    expect(canMove("interviewed", "offer_drafted", actor)).toBe(false);
    expect(canMove("offer_drafted", "offer_sent", actor)).toBe(false);
  });
  it("never skips or goes backwards", () => {
    expect(canMove("applied", "interview_invited", "hr_admin")).toBe(false);
    expect(canMove("interviewed", "screened", "hr_admin")).toBe(false);
  });
  it("lets a candidate withdraw from every open stage and no closed one", () => {
    for (const s of STAGES) expect(canMove(s, "withdrawn", "candidate")).toBe(isOpen(s));
  });
});
