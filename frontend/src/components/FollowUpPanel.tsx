/**
 * Stateful follow-up drill-down panel anchored to `previous_interaction_id`.
 *
 * Allows analysts and judges to ask follow-up recalculation questions without
 * re-uploading files. Displays 3 clickable suggested prompts, renders a clean
 * markdown-formatted answer, and embeds fresh Python code/stdout plus Excel
 * and PDF citation chips inline for each turn.
 */

import { useState, type FormEvent, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Loader2,
  Send,
  Terminal,
} from "lucide-react";
import type { FollowUpResponse } from "../types/audit";
import { formatModelName } from "./verdict";

interface FollowUpPanelProps {
  interactionId: string;
  suggestedQuestions: string[];
  history: FollowUpResponse[];
  isSubmitting: boolean;
  error: string | null;
  onAsk: (question: string) => void;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-parchment px-1.5 py-0.5 font-mono text-xs text-ink"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{tok}</span>;
  });
}

function CleanAnswerText({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`list-${keyBase}`} className="list-disc pl-5 space-y-1 text-sm text-ink-secondary">
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInlineMarkdown(item)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }
    if (/^[-*]\s+/.test(line)) {
      listItems.push(line.replace(/^[-*]\s+/, ""));
      return;
    }
    flushList(idx);
    if (/^#{1,4}\s+/.test(line)) {
      blocks.push(
        <h4 key={idx} className="pt-1 text-sm font-bold text-ink">
          {renderInlineMarkdown(line.replace(/^#{1,4}\s+/, ""))}
        </h4>,
      );
    } else if (/^\|/.test(line)) {
      blocks.push(
        <pre key={idx} className="font-mono text-xs text-ink-secondary overflow-x-auto">
          {line}
        </pre>,
      );
    } else {
      blocks.push(
        <p key={idx} className="text-sm leading-relaxed text-ink-secondary max-w-[76ch]">
          {renderInlineMarkdown(line)}
        </p>,
      );
    }
  });
  flushList(lines.length);

  return <div className="space-y-2">{blocks}</div>;
}

function FollowUpTurn({ item }: { item: FollowUpResponse }) {
  const [showCode, setShowCode] = useState(false);

  return (
    <div className="border-t border-line pt-5 space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-ink">{item.question}</div>
        <span className="font-mono text-xs text-ink-muted">
          {formatModelName(item.model)} · {item.interaction_id.slice(0, 14)}...
        </span>
      </div>

      <CleanAnswerText text={item.answer} />

      {(item.python_stdout || item.python_code) && (
        <div className="space-y-2">
          <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-emerald-300">
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-1.5 font-mono text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5" />
                Python stdout
              </span>
              {item.python_code && (
                <button
                  type="button"
                  onClick={() => setShowCode((v) => !v)}
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                >
                  {showCode ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  {showCode ? "Hide code" : "Show code"}
                </button>
              )}
            </div>
            {showCode && item.python_code && (
              <pre className="code-scroll max-h-56 overflow-auto border-b border-slate-800 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-200">
                <code>{item.python_code}</code>
              </pre>
            )}
            <pre className="code-scroll max-h-56 overflow-auto p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap">
              {item.python_stdout || "(no stdout output)"}
            </pre>
          </div>
        </div>
      )}

      {(item.excel_citations.length > 0 || item.pdf_citations.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {item.excel_citations.map((cit, idx) => (
            <span
              key={`xls-${idx}`}
              title={`${cit.label}: ${cit.value}`}
              className="inline-flex items-center gap-1.5 rounded border border-line-strong bg-parchment/70 px-2.5 py-1 font-mono text-xs text-ink"
            >
              <FileSpreadsheet className="h-3 w-3 text-ink-muted" />
              {cit.coordinate}
            </span>
          ))}
          {item.pdf_citations.map((cit, idx) => (
            <span
              key={`pdf-${idx}`}
              title={cit.quote}
              className="inline-flex items-center gap-1.5 rounded border border-line-strong bg-parchment/70 px-2.5 py-1 font-mono text-xs text-ink"
            >
              <FileText className="h-3 w-3 text-ink-muted" />
              Page {cit.page}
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
            Ask follow-up recalculations without re-uploading files. Each question executes fresh Python in the same session.
          </p>
        </div>
        <span className="font-mono text-xs text-ink-muted" title={interactionId}>
          previous_interaction_id: {interactionId.slice(0, 18)}...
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
          placeholder="Example: Recalculate Debt-to-Equity including Note 14 lease liabilities"
          className="flex-1 rounded-lg border border-line-strong bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isSubmitting || question.trim().length < 2}
          className="transition-surface inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 shrink-0 cursor-pointer"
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
          Executing fresh Python verification in stateful session...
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
