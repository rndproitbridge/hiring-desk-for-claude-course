/** Words copied exactly from the CV or an answer. */
export const Quote = ({ children }: { children: string }) => <q className="quote">{withRemoved(children)}</q>;

/** Shows "[removed]" as a black bar, so nobody mistakes it for the candidate's words. */
export function withRemoved(text: string) {
  return text.split("[removed]").flatMap((part, i) => (i ? [<span key={i} className="removed">removed</span>, part] : [part]));
}

/** The CV as the AI saw it, with every quoted line marked. */
export function MarkedText({ text, quotes }: { text: string; quotes: (string | null | undefined)[] }) {
  const ranges = quotes.filter((q): q is string => !!q).map((q) => [text.indexOf(q), text.indexOf(q) + q.length])
    .filter(([from]) => from >= 0).sort((a, b) => a[0] - b[0]);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [from, to] of ranges) {
    if (to <= at) continue; // inside a line that is already marked
    const start = Math.max(from, at);
    parts.push(<span key={`t${at}`}>{withRemoved(text.slice(at, start))}</span>, <mark key={`m${start}`} className="bg-marker text-ink">{withRemoved(text.slice(start, to))}</mark>);
    at = to;
  }
  return <div className="text-sm leading-relaxed whitespace-pre-line">{parts}<span>{withRemoved(text.slice(at))}</span></div>;
}

/** A score out of 5 as five blocks, plus the number for anyone who cannot see them. */
export function Score({ value }: { value: number | null }) {
  if (value === null) return <span className="text-sm text-muted">No evidence</span>;
  return (
    <span className="inline-flex items-center gap-2" title={`${value} out of 5`}>
      <span className="flex gap-0.5" aria-hidden>{[1, 2, 3, 4, 5].map((n) => <span key={n} className={`h-2 w-4 rounded-full ${n <= value ? "bg-ai" : "bg-ai/15"}`} />)}</span>
      <span className="text-sm tabular-nums">{value}<span className="sr-only"> out of 5</span></span>
    </span>
  );
}

const STYLE = { shortlist: "bg-good-soft text-good", hold: "bg-human-soft text-human", reject: "bg-bad-soft text-bad" } as const;
export const Recommendation = ({ value }: { value: keyof typeof STYLE }) => <span className={`chip capitalize ${STYLE[value]}`}>{value}</span>;

type Row = { id: string; name: string; weight: number; score: number | null; quote: string | null; reason: string };
/** One row per criterion: the score, the reason, and the words it rests on. */
export function ScoreTable({ rows }: { rows: Row[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-x-6 gap-y-1.5 py-4 sm:grid-cols-[13rem_1fr]">
          <div>
            <p className="font-medium">{r.name} <span className="text-sm font-normal text-muted tabular-nums">{r.weight}%</span></p>
            <Score value={r.score} />
          </div>
          <div className="min-w-0">
            {r.quote && <p className="mb-1"><Quote>{r.quote}</Quote></p>}
            <p className="text-sm text-muted">{r.reason}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
