import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { AppShell, type NavItem } from "@/components/app-shell";
import { Live } from "@/components/live";
import { Avatar } from "@/components/ui";
import { signOut } from "@/app/login/actions";
import { requireStaff } from "@/lib/auth";
import { GATE_STAGES } from "@/lib/rules/stages";
import { userClient } from "@/lib/supabase/server";
import { readNotification, toggleTeaching } from "./actions";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const me = await requireStaff();
  const hr = me.role === "hr_admin";
  const db = await userClient();
  const [news, waiting, toCheck] = hr ? await Promise.all([
    db.from("notifications").select("id, message, application_id").eq("audience", "hr").is("read_at", null).order("created_at", { ascending: false }).limit(5),
    db.from("applications").select("id", { count: "exact", head: true }).eq("company_id", me.company.id).in("stage", GATE_STAGES),
    db.from("onboarding_items").select("id", { count: "exact", head: true }).eq("company_id", me.company.id).eq("status", "submitted"),
  ]) : [{ data: [] }, { count: 0 }, { count: 0 }];

  const nav: NavItem[] = [
    { href: "/staff", label: "Today", icon: "today", exact: true, count: waiting.count ?? 0 },
    { href: "/staff/pipeline", label: "Pipeline", icon: "pipeline", match: ["/staff/pipeline", "/staff/applications"] },
    { href: "/staff/jobs", label: "Jobs", icon: "jobs" },
    ...(hr ? [
      { href: "/staff/onboarding", label: "Onboarding", icon: "onboarding", count: toCheck.count ?? 0 },
      { href: "/staff/handbook", label: "Handbook", icon: "handbook" },
      { href: "/staff/audit", label: "Audit log", icon: "audit" },
    ] satisfies NavItem[] : []),
    { href: "/staff/ml", label: "ML report", icon: "ml" },
  ];

  const footer = (
    <div className="space-y-3">
      {hr && (
        <form action={toggleTeaching} className="rounded-[10px] border border-line bg-card/60 p-3">
          <button role="switch" aria-checked={me.company.teachingMode} className="flex w-full items-center justify-between gap-2 text-sm font-medium">
            Teaching mode
            <span className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${me.company.teachingMode ? "justify-end bg-ai" : "bg-ink/20"}`}><span className="size-4 rounded-full bg-white shadow-sm" /></span>
          </button>
          <p className="mt-1 text-xs text-muted">Slows each agent step down and explains it.</p>
        </form>
      )}
      <div className="flex items-center gap-2.5 px-2">
        <Avatar name={me.name} size="sm" />
        <div className="min-w-0 grow leading-tight">
          <p className="truncate text-sm font-medium">{me.name}</p>
          <p className="text-xs text-muted">{hr ? "HR" : "Hiring manager"}</p>
        </div>
        <form action={signOut}>
          <button className="grid size-8 place-items-center rounded-lg text-muted hover:bg-ink/5 hover:text-ink" title="Sign out">
            <LogOut className="size-4" aria-hidden /><span className="sr-only">Sign out</span>
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <AppShell company={me.company.name} nav={nav} footer={footer}>
      {!!news.data?.length && (
        <div aria-label="Notifications" role="region" className="border-b border-human/15 bg-human-soft/60 lg:rounded-t-2xl">
          <ul className="px-5 py-1.5 text-sm sm:px-8 lg:px-10">
            {news.data.map((n) => (
              <li key={n.id} className="flex items-center gap-3 py-1">
                <Bell className="size-4 shrink-0 text-human" aria-hidden />
                <Link className="link grow" href={`/staff/applications/${n.application_id}`}>{n.message}</Link>
                <form action={readNotification.bind(null, n.id)}><button className="text-muted hover:text-ink">Dismiss</button></form>
              </li>
            ))}
          </ul>
        </div>
      )}
      <main className="px-5 py-6 sm:px-8 lg:px-10 lg:py-9">{children}</main>
      {hr && <Live tables={[{ table: "notifications", filter: `company_id=eq.${me.company.id}` }]} />}
    </AppShell>
  );
}
