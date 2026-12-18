import { STAGE_LABELS, explain, type Stage } from "@/lib/rules/stages";

export type LogRow = {
  id: number; actor_kind: "user" | "ai" | "candidate" | "system"; actor_name: string; action: string;
  before: Record<string, unknown> | null; after: Record<string, unknown> | null; created_at: string;
};
export const LOG_COLUMNS = "id, actor_kind, actor_name, action, before, after, created_at";

const WORDS: Record<string, string> = {
  "application.received": "Application received", "application.consent_given": "Agreed to AI screening",
  "cv.redacted": "Removed personal details from the CV", "interview.link_created": "Created the interview link",
  "interview.link_replaced": "Replaced the interview link", "interview.started": "Started the interview",
  "interview.finished": "Finished the interview", "interview.human_requested": "Asked for a human interview",
  "job.created": "Created the job", "job.open": "Published the job", "job.closed": "Closed the job",
};

export function describe(r: LogRow): string {
  const a = r.after ?? {}, item = a.item ? `: ${a.item}` : "";
  const stage = (v: unknown) => STAGE_LABELS[v as Stage] ?? String(v);
  switch (r.action) {
    case "stage.changed": return a.gate ? `Gate ${a.gate}: ${a.decision === "approve" ? "approved" : "declined"}. Moved to ${stage(a.stage)}` : `Moved to ${stage(a.stage)}`;
    case "stage.refused": return `Refused: could not move to ${stage(a.stage)}. ${explain(a.reason as string)}`;
    case "screening.saved": return `Recommended ${String(a.recommendation)}${a.ai_recommendation !== a.recommendation ? ` (the AI said ${String(a.ai_recommendation)})` : ""}, score ${Math.round(Number(a.score))}`;
    case "onboarding.submitted": return `Sent${item}`;
    case "onboarding.signed": return `Signed${item}`;
    case "onboarding.accepted": return `Accepted${item}`;
    case "onboarding.returned": return `Asked for it again${item}`;
    case "onboarding.ticked": return `Ticked off${item}`;
    default: return `${WORDS[r.action] ?? r.action}${a.title ? `: ${a.title}` : ""}`;
  }
}

const DOT = { user: "bg-human", ai: "bg-ai", candidate: "bg-ink", system: "bg-muted" };
const WHO = { user: "person", ai: "AI", candidate: "candidate", system: "system" };
export const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export function Timeline({ rows }: { rows: LogRow[] }) {
  return (
    <ol className="relative space-y-4 border-l border-line pl-5 text-sm">
      {rows.map((r) => (
        <li key={r.id} className="relative">
          <span aria-hidden className={`absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full ring-4 ring-card ${DOT[r.actor_kind]}`} />
          <p className={r.action === "stage.refused" ? "text-bad" : ""}>{describe(r)}</p>
          {typeof r.after?.note === "string" && <p className="text-muted">“{r.after.note}”</p>}
          <p className="text-xs text-muted">{r.actor_name} ({WHO[r.actor_kind]}), <time dateTime={r.created_at}>{when(r.created_at)}</time></p>
        </li>
      ))}
    </ol>
  );
}
