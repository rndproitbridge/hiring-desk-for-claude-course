import type { Rubric } from "@/lib/rules/screening";
import { scripted } from "../model";

/** Reads what the tools returned, as Claude would. */
export function toolReplies(messages: { role: string; content?: unknown }[]): string[] {
  return messages.flatMap((m) => (m.role === "user" && Array.isArray(m.content) ? m.content.map((b: { content?: unknown }) => String(b.content ?? "")) : []));
}

/** Used only by tests. Quotes real lines from the CV, and holds anyone who has not run a store. */
export const fakeScreener = scripted(({ messages }, turn) => {
  if (turn === 0) return [{ think: "I will read the rubric, then the CV." }, { tool: "get_rubric", input: {} }, { tool: "get_redacted_cv", input: {} }];
  const [rubricJson, cv] = toolReplies(messages);
  const rubric = JSON.parse(rubricJson) as Rubric;
  const lines = cv.split("\n").map((l) => l.trim()).filter((l) => l.length > 25 && !l.includes("[removed]") && !/^<|ignore|rank/i.test(l));
  const quote = (i: number) => lines[i % lines.length]?.slice(0, 120) ?? null;
  const met = /store manager/i.test(cv);
  return [{
    tool: "save_screening",
    input: {
      recommendation: met ? "shortlist" : "reject",
      summary: met ? "Has run a store and led a team." : "Has not run a store, but the work is closely related.",
      criteria: rubric.criteria.map((c, i) => ({ id: c.id, score: quote(i) ? 4 : null, quote: quote(i), reason: `Shows ${c.name.toLowerCase()}.` })),
      must_haves: rubric.mustHaves.map((text) => ({ text, met, quote: met ? quote(0) : null })),
      transferable: met || !quote(0) ? null : { reason: "Led shifts and dealt with customers", quote: quote(0)! },
    },
  }];
});
