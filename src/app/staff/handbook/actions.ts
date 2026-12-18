"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-form";
import { requireStaff } from "@/lib/auth";
import { explain } from "@/lib/rules/stages";
import { userClient } from "@/lib/supabase/server";

const Section = z.object({ title: z.string().trim().min(2, "Give the section a title.").max(120), body: z.string().trim().min(10, "Write the section first.").max(8000) });

export async function saveSection(id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireStaff("hr_admin");
  const input = Section.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0].message };
  const table = (await userClient()).from("handbook_sections");
  const { data, error } = id
    ? await table.update(input.data).eq("id", id).eq("company_id", me.company.id).select("id")
    : await table.insert({ ...input.data, company_id: me.company.id, position: Math.floor(Date.now() / 1000) }).select("id");
  if (error || !data.length) return { error: explain() };
  revalidatePath("/staff/handbook");
  return { message: "Saved. The Buddy uses it from now on." };
}

export async function deleteSection(id: string) {
  const me = await requireStaff("hr_admin");
  await (await userClient()).from("handbook_sections").delete().eq("id", id).eq("company_id", me.company.id);
  revalidatePath("/staff/handbook");
}
