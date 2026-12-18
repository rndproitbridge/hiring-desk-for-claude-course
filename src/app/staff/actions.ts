"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";

export async function toggleTeaching() {
  const me = await requireStaff("hr_admin");
  await (await userClient()).from("companies").update({ teaching_mode: !me.company.teachingMode }).eq("id", me.company.id);
  revalidatePath("/staff", "layout");
}

export async function readNotification(id: string) {
  await requireStaff("hr_admin");
  await (await userClient()).rpc("mark_notification_read", { p_id: id });
  revalidatePath("/staff", "layout");
}
