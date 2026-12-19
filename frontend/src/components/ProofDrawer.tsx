/**
 * Slide-over verification Proof Drawer with interactive Excel mini-grid.
 *
 * Displays three independently verifiable evidence layers:
 * 1. Interactive Excel `fx` formula bar + real spreadsheet mini-grid from
 *    `/api/workbook-slice` with cited cell(s) highlighted in the verdict color
 * 2. Deterministic Python code (wrapped + Copy button) and exact stdout output
 * 3. Crisp UTF-8 `₹`-verified PDF page citations with verbatim quotes
 */

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  FileSpreadsheet,
  FileText,
  Loader2,
  Terminal,
  X,
} from "lucide-react";
import { fetchWorkbookSlice } from "../api/client";
import type { ForensicCheckCard, WorkbookSlice } from "../types/audit";
import { VERDICT_META, VerdictPill } from "./verdict";

interface ProofDrawerProps {
  check: ForensicCheckCard | null;
  sampleId: string | null;
  auditId: string | null;
  onClose: () => void;
}

const HIGHLIGHT_RING: Record<string, string> = {
  pass: "ring-2 ring-pass bg-pass-bg text-pass font-semibold shadow-[0_0_12px_rgba(16,185,129,0.28)]",
  watch: "ring-2 ring-watch bg-watch-bg text-watch font-semibold shadow-[0_0_12px_rgba(245,158,11,0.28)]",
  red_flag: "ring-2 ring-flag bg-flag-bg text-flag font-semibold shadow-[0_0_12px_rgba(239,68,68,0.32)]",
  needs_source: "ring-2 ring-missing bg-missing-bg text-missing font-semibold",
};

export function ProofDrawer({ check, sampleId, auditId, onClose }: ProofDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [activeCitIdx, setActiveCitIdx] = useState(0);
  const [slice, setSlice] = useState<WorkbookSlice | null>(null);
  const [sliceLoading, setSliceLoading] = useState(false);
  const [sliceError, setSliceError] = useState<string | null>(null);

  useEffect(() => {
    if (!check) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [check, onClose]);

  useEffect(() => {
    setCopied(false);
    setActiveCitIdx(0);
    setSlice(null);
    setSliceError(null);
  }, [check?.check_id]);

  const citations = check?.proof.excel_citations ?? [];
  const activeCit = citations[activeCitIdx] ?? citations[0] ?? null;
  const citedCoords = new Set(citations.map((c) => c.coordinate));

  useEffect(() => {
    if (!check || !activeCit || (!sampleId && !auditId)) {
      setSlice(null);
      return;
    }
    let cancelled = false;
    setSliceLoading(true);
    setSliceError(null);

    fetchWorkbookSlice({
      sheet: activeCit.sheet,
      cell: activeCit.cell,
      sampleId,
      auditId,
      radius: 3,
    })
      .then((data) => {
        if (!cancelled) setSlice(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setSliceError(err.message);
      })
      .finally(() => {
        if (!cancelled) setSliceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [check?.check_id, activeCit?.sheet, activeCit?.cell, sampleId, auditId]);

  if (!check) return null;

  const meta = VERDICT_META[check.status];

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(check.proof.python_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS environments
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-drawer-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="drawer-panel relative z-10 flex h-full w-full max-w-2xl flex-col bg-canvas shadow-2xl border-l border-line">
        <div className="relative flex items-start justify-between gap-4 border-b border-line bg-surface px-6 py-5">
          <div className={`absolute inset-x-0 top-0 h-1 ${meta.accentBarClass}`} />
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="proof-drawer-title" className="text-lg font-bold text-ink">
                {check.title}
              </h2>
              <VerdictPill status={check.status} />
            </div>
            <div className={`font-mono text-base font-semibold tabular-nums ${meta.textClass}`}>
              {check.headline_metric}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close proof drawer"
            className="transition-surface rounded-md border border-transparent p-1.5 text-ink-muted hover:border-line hover:bg-parchment hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
          <div className="space-y-2">
            <p className="text-sm leading-relaxed text-ink">{check.summary}</p>
            <p className="text-sm text-ink-muted">
              <span className="font-semibold text-ink-secondary">Methodology:</span>{" "}
              {check.proof.methodology}
            </p>
            <p className="text-sm text-ink-muted">
              <span className="font-semibold text-ink-secondary">Threshold rule:</span>{" "}
              {check.threshold_rule}
            </p>
          </div>

          {/* 1. Interactive Excel Formula Bar & Highlighted Mini-Grid */}
          <section className="space-y-3">
            <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <FileSpreadsheet className="h-4 w-4 text-cyan-accent" />
              Excel cell evidence
            </h3>

            {citations.length === 0 ? (
              <p className="text-sm text-ink-muted">No Excel cells cited for this check.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {citations.map((cit, idx) => {
                    const selected = idx === activeCitIdx;
                    return (
                      <button
                        key={`${cit.coordinate}-${idx}`}
                        type="button"
                        onClick={() => setActiveCitIdx(idx)}
                        className={`transition-surface rounded border px-2.5 py-1 font-mono text-xs font-medium cursor-pointer ${
                          selected
                            ? `${meta.pillClass} ring-1 ring-current`
                            : "border-line-strong bg-surface text-ink-secondary hover:border-cyan-border hover:text-ink"
                        }`}
                      >
                        {cit.coordinate}
                      </button>
                    );
                  })}
                </div>

                {/* Excel-style fx formula bar */}
                {activeCit && (
                  <div className="flex items-center gap-2 rounded-lg border border-line-strong bg-surface overflow-hidden font-mono text-xs">
                    <span className="bg-parchment px-3 py-2 font-semibold text-ink border-r border-line whitespace-nowrap">
                      {activeCit.coordinate}
                    </span>
                    <span className="px-2 py-2 font-bold italic text-cyan-accent border-r border-line">
                      fx
                    </span>
                    <span className="flex-1 truncate px-1 py-2 text-ink-secondary">
                      {activeCit.formula || activeCit.value}
                    </span>
                    <span className="bg-parchment/70 px-3 py-2 text-ink font-semibold border-l border-line tabular-nums whitespace-nowrap">
                      = {activeCit.value}
                    </span>
                  </div>
                )}

                {/* Highlighted spreadsheet mini-grid */}
                {sliceLoading ? (
                  <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-5 text-xs text-ink-muted font-mono">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-accent" />
                    Loading spreadsheet slice from {activeCit?.sheet}...
                  </div>
                ) : slice && slice.rows.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-line bg-surface">
                    <table className="w-full text-left font-mono text-xs border-collapse">
                      <thead>
                        <tr className="bg-parchment text-ink-muted border-b border-line">
                          <th className="w-10 px-2.5 py-2 text-center border-r border-line font-medium">
                            #
                          </th>
                          {slice.columns.map((col) => (
                            <th
                              key={col}
                              className="px-3 py-2 border-r last:border-r-0 border-line font-semibold whitespace-nowrap"
                            >
                              <span className="text-cyan-accent mr-1.5">{col}</span>
                              <span className="font-sans font-normal text-ink-secondary">
                                {slice.column_headers[col] !== col ? slice.column_headers[col] : ""}
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {slice.rows.map((row) => (
                          <tr key={row.row_number} className="hover:bg-parchment/30">
                            <td className="px-2.5 py-2 text-center text-ink-muted bg-parchment/60 border-r border-line tabular-nums">
                              {row.row_number}
                            </td>
                            {row.cells.map((cell) => {
                              const isCited = citedCoords.has(cell.coordinate);
                              const isFocus =
                                activeCit && cell.coordinate === activeCit.coordinate;
                              return (
                                <td
                                  key={cell.coordinate}
                                  title={
                                    cell.formula
                                      ? `${cell.coordinate}: ${cell.formula} = ${cell.display}`
                                      : `${cell.coordinate}: ${cell.display}`
                                  }
                                  className={`px-3 py-2 border-r last:border-r-0 border-line whitespace-nowrap ${
                                    cell.is_numeric ? "text-right tabular-nums" : "font-sans text-ink-secondary"
                                  } ${
                                    isCited
                                      ? `${HIGHLIGHT_RING[check.status]} relative z-10`
                                      : "text-ink"
                                  } ${isFocus ? "scale-[1.01]" : ""}`}
                                >
                                  {cell.display || "—"}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : sliceError ? (
                  <p className="text-xs text-ink-muted">{sliceError}</p>
                ) : null}
              </>
            )}
          </section>

          {/* 2. Deterministic Python Verification (wrapped, copyable) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
                <Terminal className="h-4 w-4 text-cyan-accent" />
                Deterministic Python verification
              </h3>
              {check.proof.python_code && (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="transition-surface inline-flex items-center gap-1.5 rounded-md border border-line-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-cyan-border hover:text-ink cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-pass" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy code"}
                </button>
              )}
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#060A12] text-slate-100">
              <div className="flex items-center justify-between border-b border-slate-800 bg-[#0B1120] px-3.5 py-2 font-mono text-xs text-slate-400">
                <span>executed_check.py</span>
                <span className="text-sky-400">sandboxed python</span>
              </div>
              <pre className="code-scroll max-h-64 overflow-y-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
                <code>{check.proof.python_code || "# No Python snippet recorded."}</code>
              </pre>
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#0B1120] text-emerald-300">
              <div className="border-b border-slate-800 px-3.5 py-1.5 font-mono text-xs text-slate-400">
                stdout
              </div>
              <pre className="code-scroll max-h-56 overflow-y-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
                {check.proof.python_stdout || "(no stdout output)"}
              </pre>
            </div>
          </section>

          {/* 3. PDF Footnote Evidence */}
          <section className="space-y-3">
            <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <FileText className="h-4 w-4 text-cyan-accent" />
              PDF footnote evidence
            </h3>

            {check.proof.pdf_citations.length === 0 ? (
              <p className="text-sm text-ink-muted">No PDF footnote excerpts cited for this check.</p>
            ) : (
              <div className="space-y-3">
                {check.proof.pdf_citations.map((cit, idx) => (
                  <blockquote
                    key={`${cit.page}-${idx}`}
                    className="rounded-lg border border-line bg-surface p-4"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2">
                      <span className="text-sm font-semibold text-ink">{cit.section}</span>
                      <span className="rounded border border-line bg-parchment px-2 py-0.5 font-mono text-xs font-medium text-ink-secondary">
                        Page {cit.page}
                      </span>
                    </div>
                    <p className="border-l-2 border-cyan-accent pl-3 text-sm leading-relaxed text-ink-secondary italic">
                      &ldquo;{cit.quote}&rdquo;
                    </p>
                  </blockquote>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
