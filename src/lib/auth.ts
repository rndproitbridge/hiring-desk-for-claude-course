import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { userClient } from "@/lib/supabase/server";

export type StaffRole = "hr_admin" | "hiring_manager";
export type Staff = {
  kind: "staff"; userId: string; memberId: string; role: StaffRole; name: string;
  company: { id: string; name: string; teachingMode: boolean };
};
export type Person = { kind: "candidate"; userId: string; email: string };
export type Viewer = Staff | Person;

/** Who is asking? Checked with the auth server, not just read from a cookie. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const db = await userClient();
  const { data } = await db.auth.getUser();
  if (!data.user) return null;
  const { data: m } = await db.from("members").select("id, role, full_name, companies(id, name, teaching_mode)")
    .eq("user_id", data.user.id).maybeSingle();
  if (!m) return { kind: "candidate", userId: data.user.id, email: data.user.email ?? "" };
  if (m.role === "ai_agent") return null; // this account is never used in a browser
  const c = m.companies as unknown as { id: string; name: string; teaching_mode: boolean };
  return {
    kind: "staff", userId: data.user.id, memberId: m.id, role: m.role, name: m.full_name,
    company: { id: c.id, name: c.name, teachingMode: c.teaching_mode },
  };
});

export const homeFor = (v: Viewer) => (v.kind === "staff" ? "/staff" : "/me");

/** Every staff page and action starts with this. */
export async function requireStaff(...roles: StaffRole[]): Promise<Staff> {
  const v = await getViewer();
  if (!v) redirect("/login");
  if (v.kind !== "staff" || (roles.length > 0 && !roles.includes(v.role))) notFound();
  return v;
}

/** Every candidate page and action starts with this. */
export async function requireCandidate(returnTo?: string): Promise<Person> {
  const v = await getViewer();
  if (!v) redirect(returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : "/login");
  if (v.kind !== "candidate") notFound();
  return v;
}
