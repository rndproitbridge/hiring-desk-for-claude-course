import Anthropic from "@anthropic-ai/sdk";
import type { AgentName } from "./runtime";

export type ModelRequest = {
  agent: AgentName;
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  tools: Anthropic.Beta.BetaTool[];
  effort: "low" | "medium" | "high";
};
export type ModelReply = Pick<Anthropic.Beta.BetaMessage, "content" | "stop_reason" | "usage">;
export type Model = (request: ModelRequest) => Promise<ModelReply>;

/** The real Claude API. Server only. */
export function claude(apiKey: string, model: string): Model {
  const client = new Anthropic({ apiKey });
  return ({ system, messages, tools, effort }) =>
    client.beta.messages.create({
      model,
      max_tokens: 16000,
      system,
      messages,
      tools,
      thinking: { type: "adaptive", display: "summarized" },
      output_config: { effort },
      cache_control: { type: "ephemeral" }, // later turns reuse what earlier turns sent
      // If a safety filter declines a request, the API retries it on a suitable model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
}

type FakeBlock = { tool: string; input: unknown } | { think: string } | { text: string };

/** Turns a simple script into replies that look like Claude's. Used only by tests. */
export function scripted(script: (request: ModelRequest, turn: number) => FakeBlock[]): Model {
  return async (request) => {
    const turn = request.messages.filter((m) => m.role === "assistant").length;
    const content = script(request, turn).map((b, i) =>
      "tool" in b ? { type: "tool_use" as const, id: `toolu_${turn}_${i}`, name: b.tool, input: b.input }
        : "think" in b ? { type: "thinking" as const, thinking: b.think, signature: "" }
          : { type: "text" as const, text: b.text, citations: null });
    return {
      content: content as ModelReply["content"],
      stop_reason: content.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn",
      usage: { input_tokens: 1000, output_tokens: 200 } as ModelReply["usage"],
    };
  };
}
