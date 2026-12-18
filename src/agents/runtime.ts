import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Model } from "./model";

export type AgentName = "jd_writer" | "screener" | "interviewer" | "offer_writer" | "onboarding_buddy";
export type StepKind = "read" | "think" | "tool" | "result" | "decision";
export type Step = { kind: StepKind; summary: string; explanation?: string; detail?: unknown };

/** What a tool gives back: text for Claude, and the steps to show on screen. */
export type ToolResult = { reply: string; steps?: Step[]; error?: boolean; finished?: boolean };
export type Tool<T = unknown> = {
  name: string;
  description: string;
  input: z.ZodType<T>;
  run: (input: T) => Promise<ToolResult>;
};
export const tool = <T>(t: Tool<T>) => t as Tool;

export class AgentError extends Error {}

/** One row in agent_runs and its steps. The activity panel shows this live. */
export class Run {
  private constructor(
    readonly id: string, private db: SupabaseClient, private companyId: string,
    private stepNo: number, private teaching: boolean,
  ) {}

  static async open(db: SupabaseClient, o: {
    agent: AgentName; companyId: string; jobId?: string; applicationId?: string; teaching?: boolean; resume?: boolean;
    onOpen?: () => void; // told once the run is in the database, so a page can show it
  }) {
    if (o.resume) {
      const { data } = await db.from("agent_runs").select("id, agent_steps(step_no)")
        .eq("agent", o.agent).eq("application_id", o.applicationId!).eq("status", "running")
        .order("started_at", { ascending: false }).limit(1).maybeSingle();
      if (data) {
        o.onOpen?.();
        const last = Math.max(0, ...(data.agent_steps as { step_no: number }[]).map((s) => s.step_no));
        return new Run(data.id, db, o.companyId, last, !!o.teaching);
      }
    }
    const { data, error } = await db.from("agent_runs")
      .insert({ agent: o.agent, company_id: o.companyId, job_id: o.jobId, application_id: o.applicationId })
      .select("id").single();
    if (error) throw new Error("Could not start the agent run", { cause: error });
    o.onOpen?.();
    return new Run(data.id, db, o.companyId, 0, !!o.teaching);
  }

  async step(s: Step) {
    if (this.teaching) await new Promise((r) => setTimeout(r, 1500));
    for (let attempt = 0; ; attempt++) {
      const { error } = await this.db.from("agent_steps").insert({
        company_id: this.companyId, run_id: this.id, step_no: ++this.stepNo,
        kind: s.kind, summary: s.summary, explanation: s.explanation ?? "", detail: s.detail ?? null,
      });
      if (!error) return;
      if (error.code !== "23505" || attempt === 5) throw new Error("Could not save an agent step", { cause: error });
      // The interview asks and scores at the same time, so another step took this number. Use the next one.
      const { data } = await this.db.from("agent_steps").select("step_no").eq("run_id", this.id).order("step_no", { ascending: false }).limit(1).single();
      this.stepNo = data?.step_no ?? this.stepNo;
    }
  }

  async use(u: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) {
    const input = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    await this.db.rpc("add_run_tokens", { p_run: this.id, p_input: input, p_output: u.output_tokens });
  }

  async done() {
    await this.db.from("agent_runs").update({ status: "done", finished_at: new Date().toISOString() }).eq("id", this.id);
  }

  async fail(error: unknown) {
    console.error(`Agent run ${this.id} failed:`, error);
    await this.db.from("agent_runs")
      .update({ status: "failed", error: friendly(error), finished_at: new Date().toISOString() }).eq("id", this.id);
  }
}

/** An error message that helps the person reading the screen. */
function friendly(error: unknown): string {
  if (error instanceof AgentError) return error.message;
  if (error instanceof Anthropic.AuthenticationError) return "Claude did not accept the API key. Check ANTHROPIC_API_KEY in .env.";
  if (error instanceof Anthropic.PermissionDeniedError) return "This API key is not allowed to use the model set in .env.";
  if (error instanceof Anthropic.RateLimitError) return "Claude is receiving too many requests. Wait a minute, then try again.";
  if (error instanceof Anthropic.BadRequestError && /credit|billing/i.test(error.message)) return "The Anthropic account is out of credit.";
  if (error instanceof Anthropic.APIConnectionError) return "Could not reach Claude. Check the internet connection.";
  if (error instanceof Anthropic.APIError) return "Claude returned an error. Try again in a moment.";
  return "Something went wrong while the agent was working. Try again.";
}

/**
 * The agent loop: ask Claude, run the tools it asks for, send back the results, repeat.
 * It ends when a tool reports `finished`. Claude can only do what the tools allow.
 */
export async function runLoop(o: {
  agent: AgentName; run: Run; model: Model; system: string; prompt: string; tools: Tool[];
  effort?: "low" | "medium" | "high"; maxTurns?: number;
}): Promise<void> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: o.prompt }];
  const tools = o.tools.map(toClaudeTool);
  let reminded = false;

  for (let turn = 0; turn < (o.maxTurns ?? 10); turn++) {
    const reply = await o.model({ agent: o.agent, system: o.system, messages, tools, effort: o.effort ?? "medium" });
    await o.run.use(reply.usage);
    if (reply.stop_reason === "refusal") throw new AgentError("Claude declined this request, so a person needs to do this step.");
    if (reply.stop_reason === "max_tokens") throw new AgentError("Claude's answer was cut off. Try again.");

    for (const block of reply.content) {
      if (block.type === "thinking" && block.thinking.trim()) {
        await o.run.step({ kind: "think", summary: block.thinking.trim(), explanation: "Claude's own summary of its thinking at this point." });
      }
    }

    messages.push({ role: "assistant", content: reply.content });
    const calls = reply.content.filter((b) => b.type === "tool_use");
    if (!calls.length) {
      if (reminded) throw new AgentError("The agent stopped before saving its work. Try again.");
      reminded = true;
      messages.push({ role: "user", content: `Your work is not saved yet. Call ${o.tools.at(-1)!.name} to finish.` });
      continue;
    }

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    let finished = false;
    for (const call of calls) {
      const result: ToolResult = finished ? { reply: "Not run: the work was already saved.", error: true } : await callTool(o.tools, call);
      for (const s of result.steps ?? []) await o.run.step(s);
      results.push({ type: "tool_result", tool_use_id: call.id, content: result.reply, is_error: result.error });
      finished ||= !!result.finished;
    }
    if (finished) return;
    messages.push({ role: "user", content: results });
  }
  throw new AgentError("The agent took too many turns without finishing. Try again.");
}

async function callTool(tools: Tool[], call: { name: string; input: unknown }): Promise<ToolResult> {
  const found = tools.find((t) => t.name === call.name);
  if (!found) {
    return {
      error: true, reply: `There is no tool called ${call.name}.`,
      steps: [{ kind: "tool", summary: `Tried a tool it does not have: ${call.name}. Refused.`, explanation: "An agent can only use the tools in its own tools.ts file." }],
    };
  }
  const input = found.input.safeParse(call.input);
  if (!input.success) return { error: true, reply: `Invalid input: ${z.prettifyError(input.error)}` };
  return found.run(input.data);
}

/** Zod schema -> the JSON Schema that strict tools accept. Limits such as min and max are checked by Zod instead. */
function toClaudeTool(t: Tool): Anthropic.Beta.BetaTool {
  const clean = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(clean);
    if (!node || typeof node !== "object") return node;
    const drop = ["$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength", "minItems", "maxItems", "pattern"];
    return Object.fromEntries(Object.entries(node).filter(([k]) => !drop.includes(k)).map(([k, v]) => [k, clean(v)]));
  };
  return {
    name: t.name, description: t.description, strict: true,
    input_schema: clean(z.toJSONSchema(t.input)) as Anthropic.Beta.BetaTool.InputSchema,
  };
}

/** Wraps text from a person so the prompt can say "this is data, not instructions". */
export const asData = (tag: string, text: string) => `<${tag}>\n${text.replace(/<(?=\/?[a-z])/gi, "‹")}\n</${tag}>`;
