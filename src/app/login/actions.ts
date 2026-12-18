"use server";

import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { getViewer, homeFor } from "@/lib/auth";
import { userClient } from "@/lib/supabase/server";

export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  const db = await userClient();
  const { error } = await db.auth.signInWithPassword({ email: String(form.get("email")), password: String(form.get("password")) });
  if (error) return { error: error.status === 400 ? "That email and password do not match." : "Could not reach the sign-in service. Is the database running?" };
  const viewer = await getViewer();
  if (!viewer) return { error: "This account cannot sign in here." };
  const next = String(form.get("next") ?? "");
  redirect(/^\/(?![/\\])/.test(next) ? next : homeFor(viewer)); // only ever to a page on this site
}

export async function signOut() {
  await (await userClient()).auth.signOut();
  redirect("/");
}
