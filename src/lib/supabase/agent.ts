import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { agentEmail, agentPassword } from "./agent-account";

const sessions = new Map<string, { client: SupabaseClient; expires: number }>();

/**
 * Signs in as the company's AI agent. RLS still applies: this account can save agent work
 * for its own company, and cannot pass a gate or read an original CV.
 */
export async function agentClient(companyId: string): Promise<SupabaseClient> {
  const cached = sessions.get(companyId);
  if (cached && cached.expires > Date.now() + 10 * 60_000) return cached.client;
  const client = createClient(env.supabaseUrl(), env.supabaseKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: agentEmail(companyId),
    password: agentPassword(companyId, env.agentSecret()),
  });
  if (error) throw new Error("The AI agent account could not sign in. Run `npm run seed` again.", { cause: error });
  sessions.set(companyId, { client, expires: (data.session.expires_at ?? 0) * 1000 });
  return client;
}
