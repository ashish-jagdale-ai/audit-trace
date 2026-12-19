/**
 * Executive summary strip rendered above the 5-check Forensic Scorecard Grid.
 *
 * Displays company metadata, overall verdict, all 4 tabular verdict counts
 * (Pass, Watch, Red Flag, Needs source), headline takeaway, key findings, and
 * an honest label showing which verification pipeline produced the result.
 */

import type { AuditReport } from "../types/audit";
import { formatPipelineLabel, formatSessionBadge, VerdictPill } from "./verdict";

interface ExecutiveSummaryStripProps {
  report: AuditReport;
}

export function ExecutiveSummaryStrip({ report }: ExecutiveSummaryStripProps) {
  const { executive_summary: summary } = report;

  return (
    <section
      aria-label="Executive audit summary"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-bold tracking-tight text-ink">
                {report.company_name}
              </h2>
              <VerdictPill status={summary.overall_verdict} size="md" />
            </div>
            <p className="text-sm text-ink-muted">
              {report.fiscal_period} · Reporting unit: {report.currency_unit} · Sources: {report.source_pdf_name} &amp; {report.source_xlsx_name}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 shrink-0 tabular-nums">
            <div>
              <div className="font-mono text-2xl font-semibold text-pass leading-none">
                {summary.pass_count}
              </div>
              <div className="mt-1 text-sm text-ink-muted">Pass</div>
            </div>
            <div className="h-8 w-px bg-line" />
            <div>
              <div className="font-mono text-2xl font-semibold text-watch leading-none">
                {summary.watch_count}
              </div>
              <div className="mt-1 text-sm text-ink-muted">Watch</div>
            </div>
            <div className="h-8 w-px bg-line" />
            <div>
              <div className="font-mono text-2xl font-semibold text-flag leading-none">
                {summary.red_flag_count}
              </div>
              <div className="mt-1 text-sm text-ink-muted">Red Flag</div>
            </div>
            <div className="h-8 w-px bg-line" />
            <div>
              <div className="font-mono text-2xl font-semibold text-missing leading-none">
                {summary.needs_source_count ?? 0}
              </div>
              <div className="mt-1 text-sm text-ink-muted">Needs source</div>
            </div>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-ink max-w-[78ch] font-medium">
          {summary.headline}
        </p>

        {summary.key_risks.length > 0 && (
          <ul className="grid gap-2 text-sm text-ink-secondary sm:grid-cols-2">
            {summary.key_risks.map((risk, idx) => (
              <li key={idx} className="flex items-start gap-2.5 leading-snug">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink/50" />
                <span>{risk}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-muted">
          <span className="font-medium text-ink-secondary">
            {formatPipelineLabel(report.execution_mode, report.cached)}
          </span>
          <span className="font-mono rounded border border-line bg-parchment/70 px-2 py-0.5 text-ink-secondary">
            {formatSessionBadge(report.interaction_id)}
          </span>
        </div>
      </div>
    </section>
  );
}
