/**
 * Five-check Forensic Scorecard Grid.
 *
 * Displays every forensic verification card (`cash_conversion`, `receivables_divergence`,
 * `footnote_reconciliation`, `related_party_exposure`, `cross_footing_audit`) with
 * semantic Pass / Watch / Red Flag verdict styling, monospace headline metrics,
 * tabular supporting deltas, and a 1-click "Inspect proof →" trigger.
 */

import { ArrowRight, FileSpreadsheet, FileText, Terminal } from "lucide-react";
import type { ForensicCheckCard } from "../types/audit";
import { VERDICT_META, VerdictPill } from "./verdict";

interface ScorecardGridProps {
  checks: ForensicCheckCard[];
  selectedCheckId: string | null;
  onInspect: (check: ForensicCheckCard) => void;
}

export function ScorecardGrid({ checks, selectedCheckId, onInspect }: ScorecardGridProps) {
  return (
    <section aria-label="Forensic verification scorecard" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight text-ink">
          Five-check forensic scorecard
        </h2>
        <span className="text-sm text-ink-muted">
          Select any card to inspect Python code, cells, and PDF quotes
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {checks.map((check) => {
          const meta = VERDICT_META[check.status];
          const isSelected = selectedCheckId === check.check_id;

          return (
            <article
              key={check.check_id}
              onClick={() => onInspect(check)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onInspect(check);
                }
              }}
              className={`transition-surface group relative flex flex-col justify-between overflow-hidden rounded-xl border bg-surface p-5 text-left cursor-pointer ${
                isSelected
                  ? "border-ink ring-1 ring-ink"
                  : "border-line hover:border-line-strong hover:shadow-sm"
              }`}
            >
              <div className={`absolute inset-x-0 top-0 h-1 ${meta.accentBarClass}`} />

              <div className="flex flex-col gap-3.5 pt-1">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-base font-semibold text-ink leading-snug">
                    {check.title}
                  </h3>
                  <VerdictPill status={check.status} />
                </div>

                <div className={`font-mono text-lg font-semibold tabular-nums ${meta.textClass}`}>
                  {check.headline_metric}
                </div>

                <p className="text-sm leading-relaxed text-ink-secondary">{check.summary}</p>

                {check.key_metrics.length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line pt-3">
                    {check.key_metrics.slice(0, 4).map((metric, idx) => (
                      <div key={idx} className="min-w-0">
                        <dt className="truncate text-xs text-ink-muted">{metric.label}</dt>
                        <dd className="font-mono text-sm font-semibold text-ink tabular-nums">
                          {metric.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>

              <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-3.5">
                <div className="flex items-center gap-3 text-xs text-ink-muted font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1" title="Python execution proof">
                    <Terminal className="h-3.5 w-3.5" />
                    Py
                  </span>
                  <span className="inline-flex items-center gap-1" title="Excel cell citations">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    {check.proof.excel_citations.length}
                  </span>
                  <span className="inline-flex items-center gap-1" title="PDF page citations">
                    <FileText className="h-3.5 w-3.5" />
                    {check.proof.pdf_citations.length}
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink group-hover:translate-x-0.5 transition-surface">
                  Inspect proof
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
