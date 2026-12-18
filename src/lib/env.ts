import "server-only";

// The only file in src/ that reads secrets.
export const env = {
  anthropicKey: () => process.env.ANTHROPIC_API_KEY?.trim() || null,
  model: () => process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5",
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseKey: () => required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  agentSecret: () => required("AGENT_ACCOUNT_SECRET"),
  /** Browser tests only: scripted agents instead of Claude. */
  fakeAgents: () => process.env.HIREDESK_FAKE_AGENTS === "1",
};

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing from .env. Open /setup to see what is needed.`);
  return value;
}
