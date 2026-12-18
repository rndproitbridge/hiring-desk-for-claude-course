import type { SupabaseClient } from "@supabase/supabase-js";
import { agentEmail, agentPassword } from "../../src/lib/supabase/agent-account";

// Shared by the seed script and the tests. Uses the secret key, so never import this from src/.

export async function createUser(admin: SupabaseClient, email: string, password: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`Could not create ${email}: ${error.message}`);
  return data.user.id;
}

export async function createCompany(admin: SupabaseClient, c: { name: string; slug: string; about: string }, agentSecret: string) {
  const { data, error } = await admin.from("companies").insert(c).select("id").single();
  if (error) throw error;
  const id = data.id as string;
  await addMember(admin, id, await createUser(admin, agentEmail(id), agentPassword(id, agentSecret)), "ai_agent", "HireDesk AI");
  return id;
}

export async function addMember(admin: SupabaseClient, companyId: string, userId: string, role: "hr_admin" | "hiring_manager" | "ai_agent", fullName: string) {
  const { data, error } = await admin.from("members").insert({ company_id: companyId, user_id: userId, role, full_name: fullName }).select("id").single();
  if (error) throw error;
  return data.id as string;
}
