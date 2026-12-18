"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { requireStaff } from "@/lib/auth";
import { explain } from "@/lib/rules/stages";
import { agentClient } from "@/lib/supabase/agent";
import { userClient } from "@/lib/supabase/server";

/** Reminds joiners who still have something to send. Plain code: there is nothing here for Claude to decide. */
export async function sendReminders(): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const { data, error } = await (await userClient()).from("applications")
    .select("id, onboarding_items(title, status), notifications(message, read_at)").eq("company_id", me.company.id).eq("stage", "onboarding");
  if (error) return { error: explain() };
  const START = "Still to do before your first day: ";
  const messages = data.flatMap((a) => {
    const left = a.onboarding_items.filter((i) => i.status === "pending").map((i) => i.title);
    const waiting = a.notifications.some((n) => !n.read_at && n.message.startsWith(START));
    return left.length && !waiting ? [{ company_id: me.company.id, application_id: a.id, audience: "candidate", message: `${START}${left.join(", ")}.` }] : [];
  });
  if (!messages.length) return { message: "Nobody needs a new reminder." };
  const sent = await (await agentClient(me.company.id)).from("notifications").insert(messages);
  return sent.error ? { error: explain() } : { message: `Sent ${messages.length} reminder${messages.length > 1 ? "s" : ""}.` };
}

export async function reviewItem(applicationId: string, itemId: string, accept: boolean): Promise<ActionState> {
  await requireStaff("hr_admin");
  const { data, error } = await (await userClient()).rpc("review_onboarding_item", { p_item: itemId, p_accept: accept });
  revalidatePath(`/staff/onboarding/${applicationId}`);
  if (error || !data.ok) return { error: explain(data?.reason) };
}

export async function savePlan(applicationId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireStaff("hr_admin");
  const { data, error } = await (await userClient()).from("onboarding").update({ day1_plan: String(form.get("plan")).trim().slice(0, 4000) }).eq("application_id", applicationId).select("application_id");
  if (error || !data.length) return { error: explain() };
  return { message: "Saved." };
}

export async function markJoined(applicationId: string): Promise<ActionState> {
  await requireStaff("hr_admin");
  const { data, error } = await (await userClient()).rpc("move_application", { p_application: applicationId, p_to: "joined" });
  revalidatePath(`/staff/onboarding/${applicationId}`);
  if (error || !data.ok) return { error: explain(data?.reason) };
}
