import { scripted } from "../model";

/** Used only by tests. */
export const fakeInterviewer = scripted(({ messages, tools }) => {
  const prompt = String(messages[0].content);
  switch (tools.at(-1)!.name) {
    case "save_interview_plan": {
      const ids = [...prompt.matchAll(/"id":"(c\d)"/g)].map((m) => m[1]);
      const questions = Array.from({ length: Math.max(5, ids.length) }, (_, i) => ({
        criterion_id: ids[i % ids.length], question: `Tell me about a time you handled a busy day. (${i + 1})`,
      }));
      return [{ tool: "save_interview_plan", input: { questions } }];
    }
    case "save_turn":
      // Follow up once, on the first question only
      return [{ tool: "save_turn", input: { follow_up: /Question 1 of/.test(prompt) ? "What was the result?" : null } }];
    default: {
      const answer = prompt.match(/Candidate: (.+)/)?.[1] ?? null;
      return [{ tool: "save_scores", input: { score: answer ? 4 : null, quote: answer?.slice(0, 60) ?? null, reason: "Gave a clear example." } }];
    }
  }
});
