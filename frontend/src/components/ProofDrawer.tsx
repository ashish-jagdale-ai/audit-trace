/**
 * Slide-over verification Proof Drawer for inspecting a single forensic check.
 *
 * Displays three independently verifiable evidence layers:
 * 1. Deterministic Python code (with copy action) and exact stdout output
 * 2. Excel cell coordinates (`Sheet!Cell` chips + value/formula table)
 * 3. PDF page citations (`Page N` + section heading + verbatim quote)
 */

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  FileSpreadsheet,
  FileText,
  Terminal,
  X,
} from "lucide-react";
import type { ForensicCheckCard } from "../types/audit";
import { VerdictPill } from "./verdict";

interface ProofDrawerProps {
  check: ForensicCheckCard | null;
  onClose: () => void;
}

export function ProofDrawer({ check, onClose }: ProofDrawerProps) {
  const [copied, setCopied] = useState(false);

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
  }, [check?.check_id]);

  if (!check) return null;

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
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="drawer-panel relative z-10 flex h-full w-full max-w-2xl flex-col bg-canvas shadow-2xl border-l border-line">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-surface px-6 py-5">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="proof-drawer-title" className="text-lg font-bold text-ink">
                {check.title}
              </h2>
              <VerdictPill status={check.status} />
            </div>
            <div className="font-mono text-base font-semibold text-ink tabular-nums">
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

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
                <Terminal className="h-4 w-4 text-ink-secondary" />
                Deterministic Python verification
              </h3>
              {check.proof.python_code && (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="transition-surface inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-ink hover:text-ink cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-pass" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy code"}
                </button>
              )}
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3.5 py-2 font-mono text-xs text-slate-400">
                <span>executed_check.py</span>
                <span>sandboxed python</span>
              </div>
              <pre className="code-scroll max-h-64 overflow-y-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
                <code>{check.proof.python_code || "# No Python snippet recorded."}</code>
              </pre>
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-emerald-300">
              <div className="border-b border-slate-800 px-3.5 py-1.5 font-mono text-xs text-slate-400">
                stdout
              </div>
              <pre className="code-scroll max-h-56 overflow-y-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
                {check.proof.python_stdout || "(no stdout output)"}
              </pre>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <FileSpreadsheet className="h-4 w-4 text-ink-secondary" />
              Excel cell evidence
            </h3>

            {check.proof.excel_citations.length === 0 ? (
              <p className="text-sm text-ink-muted">No Excel cells cited for this check.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {check.proof.excel_citations.map((cit, idx) => (
                    <span
                      key={`${cit.coordinate}-${idx}`}
                      className="rounded border border-line-strong bg-surface px-2.5 py-1 font-mono text-xs font-medium text-ink"
                    >
                      {cit.coordinate}
                    </span>
                  ))}
                </div>

                <div className="overflow-x-auto rounded-lg border border-line bg-surface">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-line bg-parchment/70 text-ink-secondary">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Cell</th>
                        <th className="px-3.5 py-2.5 font-semibold">Line item</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Value</th>
                        <th className="px-3.5 py-2.5 font-semibold">Formula</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {check.proof.excel_citations.map((cit, idx) => (
                        <tr key={`${cit.coordinate}-row-${idx}`}>
                          <td className="px-3.5 py-2.5 font-mono text-xs font-medium text-ink whitespace-nowrap">
                            {cit.coordinate}
                          </td>
                          <td className="px-3.5 py-2.5 text-ink-secondary">{cit.label}</td>
                          <td className="px-3.5 py-2.5 font-mono text-right text-ink tabular-nums whitespace-nowrap">
                            {cit.value}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-xs text-ink-muted whitespace-nowrap">
                            {cit.formula || "literal"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="space-y-3">
            <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <FileText className="h-4 w-4 text-ink-secondary" />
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
                      <span className="font-mono text-xs font-medium text-ink-muted">
                        Page {cit.page}
                      </span>
                    </div>
                    <p className="border-l-2 border-ink/30 pl-3 text-sm leading-relaxed text-ink-secondary italic">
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
