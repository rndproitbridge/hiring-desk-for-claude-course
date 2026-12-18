"use server";

import { revalidatePath } from "next/cache";
import { answerJoiner } from "@/agents/onboarding_buddy";
import { startAgent } from "@/agents/start";
import type { ActionState } from "@/components/action-form";
import { requireCandidate } from "@/lib/auth";
import { explain, type Stage } from "@/lib/rules/stages";
import { agentClient } from "@/lib/supabase/agent";
import { userClient } from "@/lib/supabase/server";

const done = (id: string) => revalidatePath(`/me/applications/${id}`);

async function move(id: string, to: Stage): Promise<ActionState> {
  await requireCandidate();
  const { data, error } = await (await userClient()).rpc("move_application", { p_application: id, p_to: to });
  done(id);
  if (error || !data.ok) return { error: explain(data?.reason) };
}
export const acceptOffer = async (id: string) => move(id, "onboarding");
export const declineOffer = async (id: string) => move(id, "offer_declined");
export const withdraw = async (id: string) => move(id, "withdrawn");

export async function readNotification(id: string, notification: string) {
  await requireCandidate();
  await (await userClient()).rpc("mark_notification_read", { p_id: notification });
  done(id);
}

const FILES: [start: string, ext: string, type: string][] = [["%PDF", "pdf", "application/pdf"], ["\x89PNG", "png", "image/png"], ["\xff\xd8\xff", "jpg", "image/jpeg"]];

/** Sends one checklist item: a document, a form, a signature or a tick. */
export async function submitItem(id: string, itemId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireCandidate();
  const db = await userClient();
  const { data: item } = await db.from("onboarding_items").select("kind, company_id, needs_last4").eq("id", itemId).eq("application_id", id).maybeSingle();
  if (!item) return { error: explain("not_found") };
  const last4 = String(form.get("last4") ?? "").trim().toUpperCase();
  let path: string | null = null, details: Record<string, string> | null = null;
  if (item.kind === "document") {
    if (item.needs_last4 && !/^[0-9A-Z]{4}$/.test(last4)) return { error: explain("last4_needed") };
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return { error: explain("no_file") };
    if (file.size > 5 * 1024 * 1024) return { error: "This file is larger than 5 MB." };
    const start = String.fromCharCode(...new Uint8Array(await file.slice(0, 4).arrayBuffer()));
    const known = FILES.find(([s]) => start.startsWith(s));
    if (!known) return { error: "Please send a PDF, PNG or JPG file." };
    path = `${item.company_id}/${id}/${itemId}-${Date.now()}.${known[1]}`;
    const { error } = await db.storage.from("onboarding").upload(path, file, { contentType: known[2] });
    if (error) return { error: "The file did not upload. Please try again." };
  } else if (item.kind === "form") {
    details = Object.fromEntries(["name", "relation", "phone"].map((k) => [k, String(form.get(k) ?? "").trim().slice(0, 120)]));
    if (Object.values(details).some((v) => !v)) return { error: explain("form_needed") };
  } else if (item.kind === "policy" && form.get("agree") !== "on") return { error: "Tick the box to sign." };
  const { data, error } = await db.rpc("submit_onboarding_item", { p_item: itemId, p_path: path, p_last4: path ? last4 || null : null, p_form: details });
  if (error || !data.ok) return { error: explain(data?.reason) };
  done(id);
}

/** Saves the question as the joiner. The Buddy answers from its own account. */
export async function askBuddy(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireCandidate();
  const question = String(form.get("question") ?? "").trim();
  if (!question || question.length > 1000) return { error: "Write a question of up to 1,000 characters." };
  const db = await userClient();
  const { data: a } = await db.from("applications").select("company_id, stage").eq("id", id).maybeSingle();
  if (!a) return { error: explain("not_found") };
  const { error } = await db.from("buddy_messages").insert({ company_id: a.company_id, application_id: id, role: "user", content: question });
  if (error) return { error: explain("wrong_stage") };
  const companyId = a.company_id as string;
  const problem = await startAgent({ agent: "onboarding_buddy", companyId, applicationId: id }, (c) => answerJoiner({ ...c, companyId, applicationId: id }));
  if (problem) await (await agentClient(companyId)).from("buddy_messages").insert({ company_id: companyId, application_id: id, role: "assistant", content: "Sorry, I cannot answer right now. Please ask HR." });
  done(id);
}
