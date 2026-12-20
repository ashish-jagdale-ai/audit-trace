/**
 * Stateful Follow-up recalculation view (§3.7.4).
 *
 * Wired directly to `POST /api/followup` using `previous_interaction_id`.
 * Renders structured headline metric, plain-text summary (zero raw markdown),
 * native label/value breakdown table, wrapped Python code + stdout, citation
 * chips, and expandable persisted session Q&A history.
 */

import { useState, type FormEvent } from "react";
import { Check, ChevronDown, ChevronRight, Copy } from "lucide-react";
import type { FollowUpEntry } from "../../types/audit";
import { formatSessionBadge } from "../../lib/audit";
import { Chip, PillButton } from "../ui/primitives";

interface FollowUpViewProps {
  interactionId: string | null;
  suggestedQuestions: string[];
  entries: FollowUpEntry[];
  isSubmitting: boolean;
  error: string | null;
  onAsk: (question: string) => void;
}

function isNumericCell(val: string): boolean {
  const cleaned = val
    .replace(/[₹,%+()x\s,-]/gi, "")
    .replace(/Cr\.?/gi, "")
    .replace(/pts/gi, "")
    .replace(/bps/gi, "");
  return cleaned.length > 0 && !Number.isNaN(Number(cleaned));
}

function FollowUpCard({ entry, defaultExpanded }: { entry: FollowUpEntry; defaultExpanded: boolean }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [showCode, setShowCode] = useState(true);
  const [copied, setCopied] = useState(false);
  const item = entry.response;

  const paragraphs = item.answer_summary
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const handleCopy = async () => {
    const content = [item.python_code, item.python_stdout].filter(Boolean).join("\n\n# --- stdout ---\n");
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="at-card" style={{ overflow: "hidden" }}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{
          width: "100%",
          padding: "13px 15px",
          background: "transparent",
          border: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          textAlign: "left",
          cursor: "pointer",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          {expanded ? <ChevronDown size={15} color="var(--text-muted)" /> : <ChevronRight size={15} color="var(--text-muted)" />}
          <span style={{ fontSize: 13.5, fontWeight: 600, color: "#ffffff" }}>
            {item.question}
          </span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <Chip>{entry.packetName}</Chip>
          <span className="font-mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {formatSessionBadge(item.interaction_id)}
          </span>
        </span>
      </button>

      {expanded && (
        <div
          style={{
            borderTop: "1px solid var(--hairline)",
            padding: "15px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {item.headline_metric && (
            <div
              className="font-mono tabular-nums"
              style={{
                background: "var(--surface-selected)",
                border: "1px solid var(--border-strong)",
                borderRadius: 9,
                padding: "10px 12px",
                fontSize: 13.5,
                fontWeight: 700,
                color: "#ffffff",
              }}
            >
              {item.headline_metric}
            </div>
          )}

          {paragraphs.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {paragraphs.map((p, idx) => (
                <p key={idx} style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--text-secondary)" }}>
                  {p}
                </p>
              ))}
            </div>
          )}

          {/* Native structured breakdown table */}
          {item.table_columns.length > 0 && item.table_rows.length > 0 && (
            <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 9 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "var(--surface-raised)", borderBottom: "1px solid var(--hairline)" }}>
                    {item.table_columns.map((col, idx) => (
                      <th
                        key={idx}
                        style={{
                          padding: "8px 11px",
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--text-muted)",
                          textAlign: idx > 0 ? "right" : "left",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {item.table_rows.map((row, rIdx) => (
                    <tr key={rIdx} style={{ borderBottom: rIdx < item.table_rows.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                      {row.map((cell, cIdx) => {
                        const num = cIdx > 0 && isNumericCell(cell);
                        return (
                          <td
                            key={cIdx}
                            className={num ? "font-mono tabular-nums" : ""}
                            style={{
                              padding: "8px 11px",
                              textAlign: cIdx > 0 ? "right" : "left",
                              color: cIdx === 0 ? "#ffffff" : "var(--text-secondary)",
                              fontWeight: cIdx === 0 ? 500 : 400,
                              whiteSpace: "nowrap",
                            }}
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

          {/* Code & stdout proof block */}
          {(item.python_code || item.python_stdout) && (
            <div
              style={{
                background: "var(--surface-proof)",
                border: "1px solid var(--border)",
                borderRadius: 9,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 12px",
                  borderBottom: showCode ? "1px solid var(--hairline)" : "none",
                }}
              >
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                  }}
                >
                  EXECUTED PYTHON &amp; STDOUT
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    onClick={handleCopy}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "transparent",
                      border: "none",
                      color: "var(--text-muted)",
                      fontSize: 11.5,
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    {copied ? <Check size={12} color="var(--pass)" /> : <Copy size={12} />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCode((v) => !v)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--accent-link)",
                      fontSize: 11.5,
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    {showCode ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              {showCode && (
                <div style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
                  {item.python_code && (
                    <pre
                      className="at-code-scroll font-mono"
                      style={{
                        margin: 0,
                        fontSize: 11.5,
                        lineHeight: 1.55,
                        color: "var(--code)",
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        maxHeight: 210,
                        overflowY: "auto",
                      }}
                    >
                      {item.python_code}
                    </pre>
                  )}
                  {item.python_stdout && (
                    <pre
                      className="at-code-scroll font-mono"
                      style={{
                        margin: 0,
                        paddingTop: 8,
                        borderTop: "1px solid var(--hairline)",
                        fontSize: 11.5,
                        lineHeight: 1.5,
                        color: "var(--pass)",
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        maxHeight: 170,
                        overflowY: "auto",
                      }}
                    >
                      {item.python_stdout}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Citations */}
          {(item.excel_citations.length > 0 || item.pdf_citations.length > 0) && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {item.excel_citations.map((c, idx) => (
                <Chip key={`x-${idx}`} className="font-mono">{c}</Chip>
              ))}
              {item.pdf_citations.map((c, idx) => (
                <Chip key={`p-${idx}`} className="font-mono">{c}</Chip>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function FollowUpView({
  interactionId,
  suggestedQuestions,
  entries,
  isSubmitting,
  error,
  onAsk,
}: FollowUpViewProps) {
  const [question, setQuestion] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || !interactionId || isSubmitting) return;
    onAsk(trimmed);
    setQuestion("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 1040 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#ffffff" }}>Follow-up</h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
            Ask a follow-up — AuditTrace recalculates using the same filing, no re-upload needed.
          </p>
        </div>
        {interactionId && (
          <Chip className="font-mono">{formatSessionBadge(interactionId)}</Chip>
        )}
      </div>

      <div className="at-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        {!interactionId ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Run a verification first — follow-ups build on a completed audit.
          </div>
        ) : (
          <>
            {suggestedQuestions.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                {suggestedQuestions.slice(0, 3).map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => onAsk(q)}
                    className="at-transition"
                    style={{
                      background: "var(--surface-raised)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: 9,
                      padding: "6px 11px",
                      fontSize: 12,
                      color: "var(--text-secondary)",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: "flex", flexWrap: "wrap", gap: 9 }}>
              <input
                type="text"
                className="at-input"
                style={{ flex: "1 1 280px" }}
                disabled={isSubmitting}
                placeholder="What is debt-to-equity including Note 14 leases?"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <PillButton
                type="submit"
                variant="blue"
                size="sm"
                disabled={isSubmitting || question.trim().length < 2}
                style={{ padding: "10px 20px" }}
              >
                {isSubmitting ? "Calculating…" : "Ask"}
              </PillButton>
            </form>
          </>
        )}

        {error && (
          <div style={{ fontSize: 12.5, color: "var(--red)" }}>{error}</div>
        )}
      </div>

      {entries.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {entries.map((entry, idx) => (
            <FollowUpCard key={entry.id} entry={entry} defaultExpanded={idx === 0} />
          ))}
        </div>
      )}
    </div>
  );
}
