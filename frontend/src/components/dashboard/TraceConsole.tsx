/**
 * Live SSE Trace Console (§3.7.3).
 *
 * Auto-scrolls while verification stages stream in, uses humanized audit copy
 * (zero model names or internal labels), displays errors in red, and collapses
 * cleanly to "Run complete — 5 checks" once finished.
 */

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { AuditTraceStep } from "../../types/audit";
import { formatClock, humanizeAuditText } from "../../lib/audit";

interface TraceConsoleProps {
  steps: AuditTraceStep[];
  isRunning: boolean;
  defaultOpen?: boolean;
}

export function TraceConsole({ steps, isRunning, defaultOpen = false }: TraceConsoleProps) {
  const [userExpanded, setUserExpanded] = useState<boolean | null>(defaultOpen ? true : null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const hasError = steps.some((s) => s.status === "failed");
  const isExpanded = userExpanded !== null ? userExpanded : isRunning || hasError;

  useEffect(() => {
    if (isExpanded && isRunning && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [steps.length, isExpanded, isRunning]);

  if (steps.length === 0 && !isRunning) return null;

  const latest = steps[steps.length - 1];
  const headerText = isRunning
    ? latest
      ? humanizeAuditText(latest.label)
      : "Starting verification…"
    : hasError
      ? "Run encountered an error"
      : "Run complete — 5 checks";

  return (
    <div
      className="at-card"
      style={{
        background: "var(--surface-proof)",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setUserExpanded(!isExpanded)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "10px 14px",
          background: "transparent",
          border: "none",
          color: "var(--text-primary)",
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          {isExpanded ? <ChevronDown size={14} color="var(--text-muted)" /> : <ChevronRight size={14} color="var(--text-muted)" />}
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: isRunning
                ? "var(--accent-light)"
                : hasError
                  ? "var(--red)"
                  : "var(--pass)",
              flexShrink: 0,
            }}
          />
          <span className="font-mono" style={{ fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {headerText}
          </span>
        </span>
        <span className="font-mono tabular-nums" style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
          {steps.length} events
        </span>
      </button>

      {isExpanded && (
        <div
          className="at-code-scroll font-mono"
          style={{
            borderTop: "1px solid var(--hairline)",
            maxHeight: 200,
            overflowY: "auto",
            padding: "8px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: 11.5,
            lineHeight: 1.5,
          }}
        >
          {steps.map((step, idx) => {
            const color =
              step.status === "failed"
                ? "var(--red)"
                : step.status === "warning"
                  ? "var(--watch)"
                  : step.status === "completed"
                    ? "var(--pass)"
                    : "var(--accent-link)";
            const cleanDetail = humanizeAuditText(step.detail);
            return (
              <div key={`${step.step_id}-${idx}`} style={{ display: "flex", gap: 10 }}>
                <span className="tabular-nums" style={{ color: "var(--text-faint)", flexShrink: 0 }}>
                  {formatClock(step.timestamp)}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ color, fontWeight: 600 }}>{humanizeAuditText(step.label)}</span>
                  {cleanDetail && (
                    <span style={{ color: "var(--text-muted)" }}>
                      {" — "}
                      {cleanDetail}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
}
