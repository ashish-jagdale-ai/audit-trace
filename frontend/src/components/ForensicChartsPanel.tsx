/**
 * Executive integrity gauge, Recharts divergence analytics, and brief export.
 *
 * Computes the Verified Integrity Score STRICTLY over verified checks
 * (`pass + watch + red_flag`), excluding `needs_source` so interim filings with
 * absent disclosures (like Reliance H1 FY27) show honest `100 / 100 Verified ·
 * 2 Pending Source` rather than penalizing missing footnotes.
 */

import { Download } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AuditReport, ForensicCheckCard } from "../types/audit";
import { formatPipelineLabel, formatSessionBadge } from "./verdict";

interface ForensicChartsPanelProps {
  report: AuditReport;
}

function parseMetricNumber(raw?: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/₹/g, "")
    .replace(/Cr\.?/gi, "")
    .replace(/pts?/gi, "")
    .replace(/%/g, "")
    .replace(/,/g, "")
    .replace(/x$/i, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned || cleaned.toLowerCase() === "n/a" || cleaned.toLowerCase().includes("need")) {
    return null;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function findMetric(check: ForensicCheckCard | undefined, matcher: RegExp): number | null {
  if (!check) return null;
  const item = check.key_metrics.find((m) => matcher.test(m.label));
  return parseMetricNumber(item?.value);
}

function formatCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return n.toFixed(0);
}

function exportAuditBrief(report: AuditReport, score: number, verifiedCount: number) {
  const es = report.executive_summary;
  const lines: string[] = [
    `# AuditTrace AI — Forensic Verification Brief`,
    ``,
    `**Company:** ${report.company_name}`,
    `**Period:** ${report.fiscal_period} (${report.currency_unit})`,
    `**Pipeline:** ${formatPipelineLabel(report.execution_mode, report.cached)}`,
    `**Reference:** ${formatSessionBadge(report.interaction_id)}`,
    `**Verified Integrity Score:** ${verifiedCount > 0 ? `${score} / 100` : "N/A"} (${es.pass_count} Pass · ${es.watch_count} Watch · ${es.red_flag_count} Red Flag · ${es.needs_source_count ?? 0} Needs source)`,
    ``,
    `## Executive Summary`,
    es.headline,
    ``,
    `## Five Forensic Checks`,
    ``,
  ];

  for (const c of report.checks) {
    lines.push(`### ${c.title} — ${c.status.toUpperCase()} (${c.headline_metric})`);
    lines.push(c.summary);
    if (c.proof.excel_citations.length > 0) {
      lines.push(
        `- **Excel Cells:** ${c.proof.excel_citations.map((x) => `${x.coordinate}=${x.value}`).join(", ")}`,
      );
    }
    if (c.proof.pdf_citations.length > 0) {
      lines.push(
        `- **PDF Notes:** ${c.proof.pdf_citations.map((p) => `Page ${p.page} (${p.section})`).join("; ")}`,
      );
    }
    lines.push(``);
  }

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${report.sample_id || report.audit_id}-audit-brief.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const TOOLTIP_STYLE = {
  backgroundColor: "var(--at-surface)",
  border: "1px solid var(--at-line-strong)",
  borderRadius: "8px",
  color: "var(--at-ink)",
  fontSize: "12px",
  fontFamily: "var(--font-mono)",
};

export function ForensicChartsPanel({ report }: ForensicChartsPanelProps) {
  const es = report.executive_summary;
  const needsSource = es.needs_source_count ?? 0;
  const verifiedTotal = es.pass_count + es.watch_count + es.red_flag_count;
  const weighted = es.pass_count * 100 + es.watch_count * 60 + es.red_flag_count * 10;
  const score = verifiedTotal > 0 ? Math.round(weighted / verifiedTotal) : 0;

  const gaugeColor =
    score >= 85 ? "var(--at-pass)" : score >= 55 ? "var(--at-watch)" : "var(--at-flag)";

  // Radial SVG arc geometry
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.75; // 270 deg gauge
  const arcLength = circumference * arcFraction;
  const filledLength = arcLength * Math.max(0, Math.min(1, score / 100));

  const byId = Object.fromEntries(report.checks.map((c) => [c.check_id, c]));
  const cashCheck = byId["cash_conversion"];
  const recCheck = byId["receivables_divergence"];
  const debtCheck = byId["footnote_reconciliation"];
  const cfCheck = byId["cross_footing_audit"];

  // Chart 1: PAT vs OCF
  const ocfVal = findMetric(cashCheck, /^ocf$/i);
  const patVal = findMetric(cashCheck, /^pat$/i);
  const cashChartData =
    ocfVal !== null && patVal !== null
      ? [
          { name: "PAT", value: patVal, color: "#38BDF8" },
          {
            name: "OCF",
            value: ocfVal,
            color: cashCheck?.status === "red_flag" ? "#EF4444" : cashCheck?.status === "watch" ? "#F59E0B" : "#10B981",
          },
        ]
      : [];

  // Chart 2: Revenue vs Receivables YoY%
  const revYoy = findMetric(recCheck, /rev\s*yoy/i);
  const recYoy = findMetric(recCheck, /rec\s*yoy/i);
  const recChartData =
    revYoy !== null && recYoy !== null
      ? [
          { name: "Rev YoY", value: revYoy, color: "#38BDF8" },
          {
            name: "Rec YoY",
            value: recYoy,
            color: recCheck?.status === "red_flag" ? "#EF4444" : recCheck?.status === "watch" ? "#F59E0B" : "#10B981",
          },
        ]
      : [];

  // Chart 3: Debt Reconciliation OR Cross-Footing Balance (graceful needs_source state)
  const bsDebt = findMetric(debtCheck, /bs\s*(amount|debt)/i);
  const noteDebt = findMetric(debtCheck, /footnote/i);
  const cfReported = findMetric(cfCheck, /reported/i);
  const cfComputed = findMetric(cfCheck, /computed/i);

  const debtAwaiting = debtCheck?.status === "needs_source";
  const reconChartData =
    !debtAwaiting && bsDebt !== null && noteDebt !== null
      ? [
          { name: "BS Debt", value: bsDebt, color: "#38BDF8" },
          {
            name: "Footnote",
            value: noteDebt,
            color: debtCheck?.status === "red_flag" ? "#EF4444" : debtCheck?.status === "watch" ? "#F59E0B" : "#10B981",
          },
        ]
      : cfReported !== null && cfComputed !== null
        ? [
            { name: "Reported", value: cfReported, color: "#38BDF8" },
            {
              name: "Computed",
              value: cfComputed,
              color: cfCheck?.status === "red_flag" ? "#EF4444" : "#10B981",
            },
          ]
        : [];

  return (
    <section
      aria-label="Integrity score and forensic divergence charts"
      className="grid gap-4 lg:grid-cols-12"
    >
      {/* Verified Integrity Score Radial Gauge */}
      <div className="lg:col-span-3 flex flex-col justify-between rounded-xl border border-line bg-surface p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">Verified Integrity Score</h3>
          <span className="font-mono text-xs text-ink-muted">{verifiedTotal}/5 checks</span>
        </div>

        <div className="relative mx-auto my-2 flex h-36 w-36 items-center justify-center">
          <svg viewBox="0 0 128 128" className="h-full w-full -rotate-[225deg]">
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="var(--at-line-strong)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${arcLength} ${circumference}`}
            />
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke={gaugeColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${filledLength} ${circumference}`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-3xl font-bold text-ink tabular-nums leading-none">
              {verifiedTotal > 0 ? score : "--"}
            </span>
            <span className="mt-1 text-xs font-medium text-ink-muted">
              / 100 Verified
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {needsSource > 0 ? (
            <p className="text-center font-mono text-xs text-missing">
              {needsSource} Pending Source (excluded)
            </p>
          ) : (
            <p className="text-center font-mono text-xs text-ink-muted">
              All 5 checks verified
            </p>
          )}
          <button
            type="button"
            onClick={() => exportAuditBrief(report, score, verifiedTotal)}
            className="transition-surface no-print inline-flex w-full items-center justify-center gap-2 rounded-lg border border-line-strong bg-parchment px-3 py-2 text-xs font-semibold text-ink hover:border-cyan-border hover:text-cyan-accent cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export Audit Brief
          </button>
        </div>
      </div>

      {/* Chart 1: PAT vs OCF */}
      <div className="lg:col-span-3 flex flex-col rounded-xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-2 pb-2">
          <h3 className="text-sm font-semibold text-ink">Profit vs. OCF</h3>
          <span className="font-mono text-xs font-semibold text-ink-secondary tabular-nums">
            {cashCheck?.headline_metric ?? ""}
          </span>
        </div>
        {cashChartData.length > 0 ? (
          <div className="h-44 w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashChartData} margin={{ top: 10, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--at-line)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "var(--at-ink-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatCompact} tick={{ fill: "var(--at-ink-muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [`₹${Number(v ?? 0).toLocaleString()} Cr`, ""]} cursor={{ fill: "var(--at-parchment)", opacity: 0.45 }} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {cashChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-line text-xs text-ink-muted mt-auto">
            Metric breakdown in Proof Drawer
          </div>
        )}
      </div>

      {/* Chart 2: Revenue vs Trade Receivables YoY% */}
      <div className="lg:col-span-3 flex flex-col rounded-xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-2 pb-2">
          <h3 className="text-sm font-semibold text-ink">Rev vs. Receivables YoY</h3>
          <span className="font-mono text-xs font-semibold text-ink-secondary tabular-nums">
            {recCheck?.headline_metric ?? ""}
          </span>
        </div>
        {recChartData.length > 0 ? (
          <div className="h-44 w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={recChartData} margin={{ top: 10, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--at-line)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "var(--at-ink-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => `${v}%`} tick={{ fill: "var(--at-ink-muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => { const n = Number(v ?? 0); return [`${n > 0 ? "+" : ""}${n.toFixed(2)}%`, ""]; }} cursor={{ fill: "var(--at-parchment)", opacity: 0.45 }} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {recChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-line text-xs text-ink-muted mt-auto">
            YoY growth data in Proof Drawer
          </div>
        )}
      </div>

      {/* Chart 3: Debt Recon OR Cross-Footing (handles needs_source gracefully) */}
      <div className="lg:col-span-3 flex flex-col rounded-xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-2 pb-2">
          <h3 className="text-sm font-semibold text-ink">
            {debtAwaiting ? "Balance Cross-Foot" : "Debt Reconciliation"}
          </h3>
          <span className="font-mono text-xs font-semibold text-ink-secondary tabular-nums">
            {debtAwaiting ? cfCheck?.headline_metric : debtCheck?.headline_metric}
          </span>
        </div>
        {reconChartData.length > 0 ? (
          <div className="h-44 w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reconChartData} margin={{ top: 10, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--at-line)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "var(--at-ink-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatCompact} tick={{ fill: "var(--at-ink-muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [`₹${Number(v ?? 0).toLocaleString()} Cr`, ""]} cursor={{ fill: "var(--at-parchment)", opacity: 0.45 }} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {reconChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-missing-border bg-missing-bg px-3 text-center text-xs text-missing mt-auto">
            Awaiting annual footnote
          </div>
        )}
        {debtAwaiting && (
          <p className="mt-1.5 text-center font-mono text-[11px] text-missing">
            Debt footnote: Awaiting annual footnote
          </p>
        )}
      </div>
    </section>
  );
}
