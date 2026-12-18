"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { screenApplication } from "@/agents/screener";
import { startAgent } from "@/agents/start";
import type { ActionState } from "@/components/action-form";
import { getViewer } from "@/lib/auth";
import { readCv } from "@/lib/cv/extract";
import { findInstructions, redact } from "@/lib/rules/redact";
import { explain } from "@/lib/rules/stages";
import { agentClient } from "@/lib/supabase/agent";
import { userClient } from "@/lib/supabase/server";

const Form = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(120),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{7,18}$/, "Enter a phone number we can reach you on."),
  consent: z.enum(["yes", "no"], "Choose yes or no for the AI screening question."),
  email: z.email("Enter a valid email address.").optional(),
  password: z.string().min(8, "Choose a password of at least 8 characters.").optional(),
});

export async function applyForJob(jobId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const input = Form.safeParse(Object.fromEntries([...form].filter(([k]) => k !== "cv")));
  if (!input.success) return { error: input.error.issues[0].message };
  const { fullName, phone, consent } = input.data;

  // Read the CV before creating anything, so a bad file costs the candidate nothing.
  const file = form.get("cv");
  const cv = consent === "yes" ? await readCv(file instanceof File ? file : new File([], "")) : null;
  if (cv && !cv.ok) return { error: cv.error };

  const db = await userClient();
  const viewer = await getViewer();
  if (viewer?.kind === "staff") return { error: explain("staff_account") };
  if (!viewer) {
    const { email, password } = input.data;
    if (!email || !password) return { error: "Enter your email and choose a password." };
    const made = await db.auth.signUp({ email, password });
    if (made.error) {
      const back = await db.auth.signInWithPassword({ email, password });
      if (back.error) return { error: made.error.code === "user_already_exists" ? "You already have an account with this email, but the password is different. Sign in first, then apply." : `Could not create your account: ${made.error.message}` };
    } else if (!made.data.session) {
      return { error: "This Supabase project asks people to confirm their email. Turn that off in Authentication settings for the course, then try again." };
    }
  }

  const { data, error } = await db.rpc("submit_application", { p_job: jobId, p_full_name: fullName, p_phone: phone, p_consent: consent === "yes" });
  if (error) return { error: explain() };
  if (!data.ok) return { error: explain(data.reason) };
  const applicationId = data.application_id as string, companyId = data.company_id as string;

  if (cv?.ok) {
    const { data: auth } = await db.auth.getUser();
    const path = `${companyId}/${applicationId}/cv-${Date.now()}.${cv.ext}`;
    const upload = await db.storage.from("cvs").upload(path, file as File, { contentType: cv.type });
    if (upload.error) return { error: "Your CV did not upload. Please try again." };
    const ai = await agentClient(companyId);
    const clean = redact(cv.text, { fullName, phone, email: auth.user?.email ?? "" });
    const saved = await ai.rpc("save_cv", {
      p_application: applicationId, p_path: path, p_original: cv.text, p_redacted: clean.text, p_removed: clean.removed, p_flags: findInstructions(clean.text),
    });
    if (saved.error || !saved.data.ok) return { error: "Your CV was not saved. Please try again." };
    // If the agent cannot start, HR sees the application and can run the screening later.
    await startAgent({ agent: "screener", companyId, applicationId }, (c) => screenApplication({ ...c, companyId, applicationId, jobId }));
  }
  redirect(`/me/applications/${applicationId}`);
}
