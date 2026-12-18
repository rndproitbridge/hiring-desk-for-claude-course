import { Check } from "lucide-react";
import { CANDIDATE_STEPS, candidateStep } from "@/lib/rules/candidate-words";
import type { Stage } from "@/lib/rules/stages";

/** The candidate's own progress bar. Never shows scores or a draft offer. */
export function CandidateProgress({ stage, compact = false }: { stage: Stage; compact?: boolean }) {
  const at = candidateStep(stage);
  if (at < 0) return null;
  return (
    <ol aria-label="Progress" className={`grid grid-cols-6 gap-1 ${compact ? "" : "mt-8"}`}>
      {CANDIDATE_STEPS.map((label, i) => (
        <li key={label} aria-current={i === at ? "step" : undefined} className="min-w-0">
          <span aria-hidden className={`block h-1.5 rounded-full ${i < at ? "bg-ink" : i === at ? "bg-ai" : "bg-ink/10"}`} />
          {!compact && (
            <span className={`mt-2 flex items-center gap-1 truncate text-xs ${i === at ? "font-semibold text-ink" : i < at ? "text-ink" : "text-muted"}`}>
              {i < at && <Check className="size-3 shrink-0" strokeWidth={3} aria-hidden />}{label}
            </span>
          )}
          {compact && <span className="sr-only">{label}{i === at ? ", now" : ""}</span>}
        </li>
      ))}
    </ol>
  );
}
