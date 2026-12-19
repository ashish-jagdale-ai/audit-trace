/**
 * Stateful follow-up drill-down panel rendering strict structured JSON responses.
 *
 * Displays zero raw markdown:
 * - `headline_metric` callout bar
 * - plain-text `answer_summary` paragraphs
 * - native HTML comparison `<table>` (`table_columns` / `table_rows`)
 * - collapsible wrapped Python code + stdout block with Copy button
 * - styled Excel and PDF citation chips
 * - short friendly `Session #XXXX` badge (hiding raw `v1_...` IDs)
 */

import { useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  FileText,
  Loader2,
  Send,
  Terminal,
} from "lucide-react";
import type { FollowUpResponse } from "../types/audit";
import { formatModelName, formatSessionBadge } from "./verdict";

interface FollowUpPanelProps {
  interactionId: string;
  suggestedQuestions: string[];
  history: FollowUpResponse[];
  isSubmitting: boolean;
  error: string | null;
  onAsk: (question: string) => void;
}

function isNumericCell(val: string): boolean {
  const cleaned = val.replace(/[₹,%+()x\s,-]/gi, "").replace(/Cr/gi, "").replace(/pts/gi, "");
  return cleaned.length > 0 && !Number.isNaN(Number(cleaned));
}

function FollowUpTurn({ item }: { item: FollowUpResponse }) {
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  const paragraphs = item.answer_summary
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const handleCopy = async () => {
    const content = [item.python_code, item.python_stdout].filter(Boolean).join("\n\n# --- stdout ---\n");
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="border-t border-line pt-5 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-ink">{item.question}</div>
        <span className="font-mono text-xs text-ink-muted">
          {formatModelName(item.model)} · {formatSessionBadge(item.interaction_id)}
        </span>
      </div>

      {item.headline_metric && (
        <div className="rounded-lg border border-ink/15 bg-parchment/80 px-4 py-3 font-mono text-sm font-semibold text-ink tabular-nums">
          {item.headline_metric}
        </div>
      )}

      {paragraphs.length > 0 && (
        <div className="space-y-2">
          {paragraphs.map((para, idx) => (
            <p key={idx} className="text-sm leading-relaxed text-ink-secondary max-w-[76ch]">
              {para}
            </p>
          ))}
        </div>
      )}

      {item.table_columns.length > 0 && item.table_rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-parchment/70 text-ink-secondary">
              <tr>
                {item.table_columns.map((col, idx) => (
                  <th
                    key={idx}
                    className={`px-3.5 py-2.5 font-semibold whitespace-nowrap ${
                      idx > 0 ? "text-right" : "text-left"
                    }`}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {item.table_rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => {
                    const numeric = cIdx > 0 && isNumericCell(cell);
                    return (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2.5 whitespace-nowrap ${
                          cIdx === 0
                            ? "font-medium text-ink"
                            : numeric
                              ? "font-mono text-right text-ink tabular-nums"
                              : "text-right text-ink-secondary"
                        }`}
                      >
                        {cell}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(item.python_stdout || item.python_code) && (
        <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-emerald-300">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2 font-mono text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5" />
              Python execution proof
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
              >
                {showCode ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                {showCode ? "Hide code & output" : "Show code & output"}
              </button>
            </div>
          </div>

          {showCode && (
            <div>
              {item.python_code && (
                <pre className="code-scroll max-h-64 overflow-y-auto border-b border-slate-800 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                  <code>{item.python_code}</code>
                </pre>
              )}
              <pre className="code-scroll max-h-56 overflow-y-auto p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
                {item.python_stdout || "(no stdout output)"}
              </pre>
            </div>
          )}
        </div>
      )}

      {(item.excel_citations.length > 0 || item.pdf_citations.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {item.excel_citations.map((cit, idx) => (
            <span
              key={`xls-${idx}`}
              className="inline-flex items-center gap-1.5 rounded border border-line-strong bg-parchment/70 px-2.5 py-1 font-mono text-xs text-ink"
            >
              <FileSpreadsheet className="h-3 w-3 text-ink-muted shrink-0" />
              {cit}
            </span>
          ))}
          {item.pdf_citations.map((cit, idx) => (
            <span
              key={`pdf-${idx}`}
              className="inline-flex items-center gap-1.5 rounded border border-line-strong bg-parchment/70 px-2.5 py-1 font-mono text-xs text-ink"
            >
              <FileText className="h-3 w-3 text-ink-muted shrink-0" />
              {cit}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function FollowUpPanel({
  interactionId,
  suggestedQuestions,
  history,
  isSubmitting,
  error,
  onAsk,
}: FollowUpPanelProps) {
  const [question, setQuestion] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isSubmitting) return;
    onAsk(trimmed);
    setQuestion("");
  };

  return (
    <section
      aria-label="Stateful follow-up drill-down"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-lg font-bold tracking-tight text-ink">
            Stateful drill-down
          </h2>
          <p className="text-sm text-ink-muted">
            Ask follow-up recalculations without re-uploading files. Each question executes fresh Python and returns structured proof.
          </p>
        </div>
        <span className="font-mono rounded border border-line bg-parchment/70 px-2 py-0.5 text-xs text-ink-secondary">
          {formatSessionBadge(interactionId)}
        </span>
      </div>

      {suggestedQuestions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {suggestedQuestions.slice(0, 3).map((prompt, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isSubmitting}
              onClick={() => onAsk(prompt)}
              className="transition-surface rounded-md border border-line-strong bg-canvas px-3 py-1.5 text-left text-sm text-ink-secondary hover:border-ink hover:bg-parchment hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={isSubmitting}
          placeholder="Example: What if leases count as debt? Recalculate Debt-to-Equity and show Python"
          className="flex-1 rounded-lg border border-line-strong bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isSubmitting || question.trim().length < 2}
          className="transition-surface cta-glow inline-flex items-center justify-center gap-2 rounded-lg bg-btn-bg px-4 py-2.5 text-sm font-semibold text-btn-fg hover:bg-btn-hover disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none shrink-0 cursor-pointer"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          Verify in Python
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-flag-border bg-flag-bg px-4 py-3 text-sm text-flag">
          {error}
        </div>
      )}

      {isSubmitting && (
        <div className="flex items-center gap-2.5 text-sm text-ink-muted border-t border-line pt-4">
          <Loader2 className="h-4 w-4 animate-spin text-ink" />
          Executing fresh Python verification and formatting structured response...
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-5">
          {history
            .slice()
            .reverse()
            .map((item, idx) => (
              <FollowUpTurn key={`${item.interaction_id}-${idx}`} item={item} />
            ))}
        </div>
      )}
    </section>
  );
}
