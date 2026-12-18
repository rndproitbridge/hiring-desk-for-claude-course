"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookOpen, Briefcase, ChartColumn, Columns3, Inbox, Menu, ScrollText, UserRoundCheck, X } from "lucide-react";
import { Logo } from "./ui";

const ICONS = { today: Inbox, pipeline: Columns3, jobs: Briefcase, onboarding: UserRoundCheck, handbook: BookOpen, audit: ScrollText, ml: ChartColumn };
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; count?: number; exact?: boolean; match?: string[] };

/** Sidebar on wide screens, a menu button on phones. */
export function AppShell({ company, nav, footer, children }: { company: string; nav: NavItem[]; footer: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(path);
  if (open && openedAt !== path) { setOpen(false); setOpenedAt(path); } // close the phone menu after moving to a new page

  const side = (phone: boolean) => (
    <div className="flex h-full flex-col gap-6">
      <div className="px-2">
        {!phone && <Logo href="/staff" />}
        <p className={`truncate text-sm font-medium ${phone ? "" : "mt-4"}`} title={company}>{company}</p>
      </div>
      <nav aria-label="Main" className="flex flex-col gap-0.5 text-sm">
        {nav.map((item) => {
          const Icon = ICONS[item.icon];
          const here = item.exact ? path === item.href : (item.match ?? [item.href]).some((p) => path.startsWith(p));
          return (
            <Link key={item.href} href={item.href} aria-current={here ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors ${here ? "bg-card font-medium text-ink shadow-[0_1px_2px_rgb(18_40_46/0.08)]" : "text-muted hover:bg-ink/4 hover:text-ink"}`}>
              <Icon className="size-4 shrink-0" strokeWidth={here ? 2.25 : 1.75} aria-hidden />
              <span className="grow">{item.label}</span>
              {!!item.count && <span className="rounded-md bg-human-soft px-1.5 text-xs font-semibold text-human tabular-nums" aria-label={`${item.count} waiting`}>{item.count}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto">{footer}</div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh p-3 pt-5 lg:block">{side(false)}</aside>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-paper/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <Logo href="/staff" />
        <button type="button" onClick={() => { setOpen(!open); setOpenedAt(path); }} aria-expanded={open} aria-controls="phone-menu" className="btn btn-quiet btn-sm">
          {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}Menu
        </button>
      </div>
      {open && <div id="phone-menu" className="fixed inset-x-0 top-[53px] bottom-0 z-20 overflow-y-auto bg-paper p-3 lg:hidden">{side(true)}</div>}
      <div className="min-w-0 lg:py-2 lg:pr-2">
        <div className="min-h-[calc(100dvh-1rem)] bg-card lg:rounded-2xl lg:border lg:border-line">{children}</div>
      </div>
    </div>
  );
}
