import { readFile } from "node:fs/promises";
import path from "node:path";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";

export const metadata = { title: "ML report" };

type Method = {
  name: string; pairs: number; precision: number; recall: number; agreement: number;
  shortlist_rate: Record<"A" | "B", number>; found: Record<"A" | "B", number>; ratio: number; ratio_low: number; ratio_high: number;
};
type Report = {
  pairs: number; shortlisted: number; groups: Record<"A" | "B", number>; fair_line: number; methods: Method[]; recall_at_baseline_precision: number;
  weights: { name: string; weight: number }[]; ship: { beats_baseline: boolean; passes_bias_check: boolean };
};
const pct = (n: number) => `${Math.round(n * 100)}%`;

export default async function MlReportPage() {
  await requireStaff();
  const report: Report | null = await readFile(path.join(process.cwd(), "ml", "report.json"), "utf8").then(JSON.parse, () => null);
  if (!report) return <div className="max-w-2xl"><h1>ML report</h1><p className="mt-4 rounded-[10px] border border-line p-4">There is no report yet. Run <code>npm run ml:setup</code>, then <code>npm run ml:train</code>.</p></div>;
  const rule = report.methods.find((m) => m.name === "Keyword rule")!, model = report.methods.find((m) => m.name === "ML model")!;
  const missed = Math.round((1 - rule.found.B) * 100);
  return (
    <div className="max-w-4xl space-y-10">
      <PageHeader title="ML report" help={`Different ways to shortlist the same ${report.pairs} made-up CVs, compared with what an HR panel chose. These scores are for learning. They never decide anything in HireDesk.`} />

      <section>
        <h2 className="text-lg">The keyword rule misses {missed}% of the good candidates in group B</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">Group B did the same work, but describes it in everyday words: &ldquo;tallied the till&rdquo; instead of &ldquo;handled daily cash&rdquo;. No method was shown the group. We looked at it only afterwards, to check.</p>
        <RatioChart methods={report.methods} line={report.fair_line} />
        <p className="max-w-prose text-sm">A ratio of 1 means both groups are shortlisted equally often. Below {report.fair_line} is a common warning sign. The bar shows where the true ratio could lie, given only {report.pairs} CVs, so one number above the line is not proof of fairness.</p>
      </section>

      <section className="section overflow-x-auto">
        <h2 className="mb-2 text-lg">How often does each one agree with HR?</h2>
        <table className="w-full min-w-[38rem] text-sm tabular-nums">
          <thead className="text-left text-muted"><tr className="border-b border-line">{["", "Right when it says yes", "Good people found", "Found in group A", "Found in group B", "Shortlists A", "Shortlists B"].map((h) => <th key={h} className="py-2 pr-4 align-bottom font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{report.methods.map((m) => (
            <tr key={m.name}><th className="py-2 pr-4 text-left font-medium">{m.name}{m.pairs !== report.pairs && <span className="font-normal text-muted"> ({m.pairs} CVs)</span>}</th>
              {[m.precision, m.recall, m.found.A, m.found.B, m.shortlist_rate.A, m.shortlist_rate.B].map((v, i) => <td key={i} className="py-2 pr-4">{pct(v)}</td>)}</tr>
          ))}</tbody>
        </table>
        <p className="mt-3 text-sm text-muted">Every CV was scored by a model that had not seen it in training. Each method picks as many people as HR did.
          {!report.methods.some((m) => m.name === "AI Screener") && <> The AI Screener has not been run on this data yet. The instructor can add it with <code>npm run ml:screener</code>.</>}</p>
      </section>

      <section className="section grid gap-10 md:grid-cols-2">
        <div>
          <h2 className="mb-3 text-lg">Would we ship the model?</h2>
          <ul className="space-y-2 text-sm">
            <Rule ok={report.ship.beats_baseline}>It finds {pct(report.recall_at_baseline_precision)} of the good people when it is as often right as the keyword rule, which finds {pct(rule.recall)}.</Rule>
            <Rule ok={report.ship.passes_bias_check}>Its fairness ratio is {model.ratio.toFixed(2)}, against a line of {report.fair_line}.</Rule>
          </ul>
        </div>
        <div>
          <h2 className="mb-3 text-lg">What the model looks at</h2>
          <ol className="space-y-1.5 text-sm">{[...report.weights].sort((a, b) => b.weight - a.weight).map((w) => <li key={w.name} className="flex justify-between gap-4"><span>{w.name}</span><span className="text-muted tabular-nums">{w.weight.toFixed(2)}</span></li>)}</ol>
          <p className="mt-3 text-sm text-muted">A higher number counts for more. It learns from what HR chose before, so if HR had been unfair, the model would be too.</p>
        </div>
      </section>
    </div>
  );
}

const Rule = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => (
  <li className="flex gap-2"><span className={`shrink-0 font-semibold ${ok ? "text-good" : "text-bad"}`}>{ok ? "✓ Yes" : "✗ No"}</span><span>{children}</span></li>
);

/** One dot per method with its 95% range. The numbers are also in text, so nothing depends on seeing the chart. */
function RatioChart({ methods, line }: { methods: Method[]; line: number }) {
  const max = Math.ceil(Math.max(1.2, ...methods.map((m) => m.ratio_high)) * 5) / 5;
  const x = (v: number) => `${(v / max) * 100}%`;
  const ticks = Array.from({ length: Math.round(max / 0.2) + 1 }, (_, i) => i * 0.2);
  return (
    <figure className="my-6 grid grid-cols-[6.5rem_1fr] text-sm sm:grid-cols-[8rem_1fr]" aria-label="Group B's shortlist rate divided by group A's">
      <span />
      <div className="relative h-6 text-xs"><span className="absolute -translate-x-full pr-2 whitespace-nowrap" style={{ left: x(line) }}>Warning line, {line}</span></div>
      {methods.map((m) => (
        <div key={m.name} className="contents">
          <span className="self-center font-medium">{m.name}</span>
          <div className="group relative h-14" tabIndex={0} aria-label={`${m.name}: ${m.ratio.toFixed(2)}, between ${m.ratio_low.toFixed(2)} and ${m.ratio_high.toFixed(2)}`}>
            {ticks.map((t) => <span key={t} className="absolute inset-y-0 w-px bg-line" style={{ left: x(t) }} />)}
            <span className="absolute inset-y-0 w-px bg-ink" style={{ left: x(line) }} />
            <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded bg-ai/35" style={{ left: x(m.ratio_low), width: x(m.ratio_high - m.ratio_low) }} />
            <span className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-ai ring-2 ring-card" style={{ left: x(m.ratio) }} />
            <span className="absolute top-0.5 -translate-x-1/2 bg-card px-1 font-semibold tabular-nums" style={{ left: x(m.ratio) }}>{m.ratio.toFixed(2)}</span>
            <span role="tooltip" className="pointer-events-none absolute top-full z-10 hidden -translate-x-1/2 -translate-y-3 rounded-md bg-ink px-2.5 py-1.5 text-xs whitespace-nowrap text-white group-hover:block group-focus:block" style={{ left: x(Math.min(m.ratio, max * 0.75)) }}>
              Shortlists {pct(m.shortlist_rate.A)} of A and {pct(m.shortlist_rate.B)} of B. Range {m.ratio_low.toFixed(2)} to {m.ratio_high.toFixed(2)}
            </span>
          </div>
        </div>
      ))}
      <span />
      <div className="relative h-5 text-xs text-muted tabular-nums">{ticks.map((t) => <span key={t} className="absolute top-1 -translate-x-1/2" style={{ left: x(t) }}>{t.toFixed(1)}</span>)}</div>
    </figure>
  );
}
