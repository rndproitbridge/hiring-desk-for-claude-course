import { STUCK_AFTER_MS } from "@/agents/start";
import { Bot, Check } from "lucide-react";
import { Live } from "./live";

export type RunRow = {
  id: string; agent: string; status: "running" | "done" | "failed"; error: string | null;
  input_tokens: number; output_tokens: number; started_at: string; finished_at: string | null;
  agent_steps: { id: string; step_no: number; kind: "read" | "think" | "tool" | "result" | "decision"; summary: string; explanation: string; detail: unknown }[];
};

/** Ask for this with .order("step_no", { referencedTable: "agent_steps" }) */
export const RUN_COLUMNS = "id, agent, status, error, input_tokens, output_tokens, started_at, finished_at, agent_steps(id, step_no, kind, summary, explanation, detail)";

export const AGENT_NAMES: Record<string, string> = {
  jd_writer: "JD Writer", screener: "Screener", interviewer: "Interviewer", offer_writer: "Offer Writer", onboarding_buddy: "Onboarding Buddy",
};
// Teal for what the AI concluded, ink for what it did, grey for what it read
const KINDS = {
  read: { label: "Read", dot: "bg-card ring-muted/50" },
  think: { label: "Think", dot: "bg-card ring-ai/50" },
  tool: { label: "Tool", dot: "bg-ink/60 ring-ink/60" },
  result: { label: "Result", dot: "bg-ai ring-ai" },
  decision: { label: "Decision", dot: "bg-ink ring-ink" },
};

export function ActivityPanel({ runs, teaching, filter, empty }: { runs: RunRow[]; teaching: boolean; filter: string; empty: string }) {
  return (
    <section aria-label="Agent activity" className="space-y-3 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:pb-4">
      <div className="flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-md bg-ai-soft text-ai"><Bot className="size-3.5" aria-hidden /></span>
        <h2>Agent activity</h2>
        {teaching && <span className="chip ml-auto bg-ai-soft text-ai">Teaching mode</span>}
      </div>
      {!runs.length && <p className="rounded-[10px] border border-dashed border-line px-4 py-5 text-sm text-muted">{empty}</p>}
      {runs.map((run) => <RunView key={run.id} run={run} teaching={teaching} />)}
      <Live tables={[{ table: "agent_steps" }, { table: "agent_runs", filter }]} />
    </section>
  );
}

function RunView({ run, teaching }: { run: RunRow; teaching: boolean }) {
  const stuck = run.status === "running" && run.agent !== "interviewer" && isOld(run.started_at);
  const status = stuck ? "failed" : run.status;
  const seconds = run.finished_at ? Math.max(1, Math.round((+new Date(run.finished_at) - +new Date(run.started_at)) / 1000)) : null;
  return (
    <div className={`panel overflow-hidden ${status === "running" ? "border-ai/40 ring-3 ring-ai/8" : ""}`} data-run={run.agent} data-status={status}>
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
        <span className="font-semibold text-ai">{AGENT_NAMES[run.agent]}</span>
        {status === "running" && <span className="flex items-center gap-2 text-xs font-medium text-ai"><span className="size-3 animate-spin rounded-full border-2 border-ai border-t-transparent" />Working</span>}
        {status === "done" && <span className="flex items-center gap-1 text-xs text-good"><Check className="size-3.5" aria-hidden />Finished</span>}
        {status === "failed" && <span className="text-xs font-medium text-bad">Stopped</span>}
      </div>
      <ol aria-live="polite" className="relative px-4 pb-1 before:absolute before:top-0 before:bottom-4 before:left-[1.28rem] before:w-px before:bg-line">
        {run.agent_steps.map((s) => (
          <li key={s.id} className="relative animate-arrive py-2 pl-6 text-sm">
            <span aria-hidden className={`absolute top-[0.6rem] left-[0.05rem] size-2 rounded-full ring-2 ${KINDS[s.kind].dot}`} />
            <p className="text-xs text-muted">{KINDS[s.kind].label}</p>
            <p className={s.kind === "think" ? "line-clamp-4 text-muted" : ""}>{s.summary}</p>
            {teaching && s.explanation && <p className="mt-1 rounded-md bg-ai-soft/60 px-2 py-1 text-[0.8rem] leading-snug text-ai">{s.explanation}</p>}
            {!!s.detail && (
              <details className="mt-1 text-xs text-muted">
                <summary className="hover:text-ink">Details</summary>
                <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-paper p-2 whitespace-pre-wrap">{JSON.stringify(s.detail, null, 2)}</pre>
              </details>
            )}
          </li>
        ))}
      </ol>
      {status === "failed" && <p className="border-t border-line bg-bad-soft px-4 py-2.5 text-sm text-bad">{stuck ? "This run was cut off, probably by a restart. Run it again." : run.error}</p>}
      {status === "done" && (
        <p className="border-t border-line bg-paper/40 px-4 py-2 text-xs text-muted tabular-nums">
          {run.agent_steps.length} steps, {seconds} s, {(run.input_tokens + run.output_tokens).toLocaleString("en-IN")} tokens ({run.input_tokens.toLocaleString("en-IN")} in, {run.output_tokens.toLocaleString("en-IN")} out)
        </p>
      )}
    </div>
  );
}

const isOld = (startedAt: string) => Date.now() - +new Date(startedAt) > STUCK_AFTER_MS;
