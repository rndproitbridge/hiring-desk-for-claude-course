import { scripted } from "../model";
import { toolReplies } from "../screener/fake";

/** Used only by tests. */
export const fakeBuddy = scripted(({ messages }, turn) => {
  const question = String(messages[0].content).split("<question>\n")[1]?.split("\n</question>")[0] ?? "";
  if (/checklist|left to do/i.test(question)) {
    return turn === 0 ? [{ tool: "get_checklist", input: {} }]
      : [{ tool: "save_reply", input: { source: "checklist", answer: "You still have some documents to send.", section_ids: [] } }];
  }
  if (turn === 0) return [{ tool: "search_handbook", input: { query: question } }];
  const [, id, title] = toolReplies(messages)[0].match(/Section id ([\w-]+): (.+)/) ?? [];
  return [{ tool: "save_reply", input: id
    ? { source: "handbook", answer: `This is covered under ${title}.`, section_ids: [id] }
    : { source: "not_found", answer: "Probably casual clothes.", section_ids: [] } }];
});
