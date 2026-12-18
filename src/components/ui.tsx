import Link from "next/link";
import { Lock } from "lucide-react";

/** The mark: a teal track that stops at a marigold gate. */
export function Logo({ href = "/", name = true, className = "" }: { href?: string; name?: boolean; className?: string }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2 font-semibold tracking-[-0.02em] ${className}`}>
      <Mark />
      {name && <span>HireDesk</span>}
    </Link>
  );
}

export function Mark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden>
      <rect width="28" height="28" rx="7" fill="var(--color-ink)" />
      <path d="M6.5 14h9" stroke="#5fb8bf" strokeWidth="3" strokeLinecap="round" />
      <rect x="19" y="7" width="3.5" height="14" rx="1.75" fill="var(--color-human-bright)" />
    </svg>
  );
}

/** Initials in a circle. Neutral on purpose: colour in this app means AI or person. */
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const box = { sm: "size-7 text-[0.7rem]", md: "size-9 text-xs", lg: "size-12 text-base" }[size];
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-ink/7 font-semibold text-ink/80 ${box}`}>{initials}</span>;
}

/** Title, one line of help, and the page's main actions. */
export function PageHeader({ title, help, children, back }: { title: React.ReactNode; help?: React.ReactNode; children?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-7">
      {back && <Link href={back.href} className="mb-3 inline-block text-sm text-muted hover:text-ink">{back.label}</Link>}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1>{title}</h1>
          {help && <p className="mt-1 max-w-2xl text-sm text-muted">{help}</p>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </header>
  );
}

/** "Gate 2" with a lock, in marigold. */
export function GateTag({ n, quiet = false }: { n: number; quiet?: boolean }) {
  return (
    <span className={`chip ${quiet ? "bg-paper text-muted" : "bg-human-soft text-human"}`}>
      <Lock className="size-3" strokeWidth={2.5} aria-hidden />Gate {n}
    </span>
  );
}

/** What to do when there is nothing here yet. */
export function Empty({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-[10px] border border-dashed border-line px-6 py-8">
      {icon && <span className="text-muted">{icon}</span>}
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-prose text-sm text-muted">{children}</div>}
    </div>
  );
}

/** "3 days" since a date, for how long something has waited. */
export function since(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - +new Date(iso)) / 60000));
  if (mins < 60) return mins <= 1 ? "just now" : `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "1 day" : `${days} days`;
}
