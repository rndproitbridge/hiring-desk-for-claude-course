import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";
import { claude, type Model } from "./model";
import type { AgentName } from "./runtime";

/** The real model, scripted agents in browser tests, or null when the API key is missing. */
export async function getModel(): Promise<Model | null> {
  if (env.fakeAgents()) return (await import("./fakes")).fakeModel;
  const key = env.anthropicKey();
  return key ? claude(key, env.model()) : null;
}

export const NO_KEY = "The AI agents need a Claude API key. Add ANTHROPIC_API_KEY to .env and restart. See /setup.";

export const loadPrompt = (agent: AgentName) =>
  readFile(path.join(process.cwd(), "src", "agents", agent, "prompt.md"), "utf8");
