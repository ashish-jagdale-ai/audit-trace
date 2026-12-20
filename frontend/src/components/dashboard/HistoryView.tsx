/**
 * History view (§3.6) modeled on Mercury's Transactions ledger.
 *
 * Filter pills: Recent (default), Clean runs, Flagged, My uploads.
 * CSS grid `64px 1fr auto auto` with hairline dividers (no zebra striping).
 * Clicking any row loads that run's results on Home.
 */

import { useState } from "react";
import type { HistoryRun } from "../../types/audit";
import { formatShortDate } from "../../lib/audit";
import { Avatar, VERDICT_STYLE, VerdictPill } from "../ui/primitives";

type HistoryFilter = "recent" | "clean" | "flagged" | "uploads";

interface HistoryViewProps {
  runs: HistoryRun[];
  onOpenRun: (run: HistoryRun) => void;
}

const FILTERS: { id: HistoryFilter; label: string }[] = [
  { id: "recent", label: "Recent" },
  { id: "clean", label: "Clean runs" },
  { id: "flagged", label: "Flagged" },
  { id: "uploads", label: "My uploads" },
];

export function HistoryView({ runs, onOpenRun }: HistoryViewProps) {
  const [filter, setFilter] = useState<HistoryFilter>("recent");

  const filtered = runs.filter((run) => {
    if (filter === "clean") return run.worstVerdict === "pass";
    if (filter === "flagged") return run.worstVerdict !== "pass";
    if (filter === "uploads") return run.source === "upload";
    return true;
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 1040 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#ffffff" }}>History</h1>
        <button
          type="button"
          onClick={() => setFilter("recent")}
          style={{
            background: "transparent",
            border: "none",
            color: "var(--accent-link)",
            fontSize: 12.5,
            fontWeight: 500,
            cursor: "pointer",
            padding: 0,
          }}
        >
          View all ›
        </button>
      </div>

      {/* Filter pills */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className="at-pill-btn"
              style={{
                padding: "6px 12px",
                fontSize: 12,
                background: active ? "var(--accent)" : "var(--surface-raised)",
                border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
                color: active ? "#ffffff" : "var(--text-secondary)",
              }}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Table */}
      <div className="at-card" style={{ padding: "12px 14px" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "64px 1fr auto auto",
            gap: 10,
            padding: "4px 6px 10px",
            borderBottom: "1px solid var(--hairline)",
            fontSize: 11,
            fontWeight: 600,
            color: "var(--text-muted)",
          }}
        >
          <span>Date ↓</span>
          <span>Filing</span>
          <span style={{ textAlign: "right" }}>Score</span>
          <span style={{ textAlign: "right" }}>Verdict</span>
        </div>

        {filtered.length === 0 ? (
          <div style={{ padding: "26px 8px", textAlign: "center", fontSize: 13, color: "var(--text-muted)" }}>
            {runs.length === 0
              ? "No runs yet — run a verification to see it here."
              : "No runs match this filter."}
          </div>
        ) : (
          <div>
            {filtered.map((run) => {
              const avatarColor = VERDICT_STYLE[run.worstVerdict].color;
              const isFlagged = run.worstVerdict !== "pass";
              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => onOpenRun(run)}
                  className="at-transition"
                  style={{
                    width: "100%",
                    display: "grid",
                    gridTemplateColumns: "64px 1fr auto auto",
                    gap: 10,
                    alignItems: "center",
                    padding: "9px 6px",
                    border: "none",
                    borderBottom: "1px solid var(--hairline)",
                    background: "transparent",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-raised)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <span className="tabular-nums" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {formatShortDate(run.timestamp)}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                    <Avatar
                      initial={run.filingName}
                      size={26}
                      bg={run.worstVerdict === "pass" ? "#166534" : run.worstVerdict === "watch" ? "#92400e" : run.worstVerdict === "needs_source" ? "#5b21b6" : "#9f1239"}
                    />
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 550,
                        color: "#ffffff",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {run.filingName}
                    </span>
                    {isFlagged && (
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: "50%",
                          background: avatarColor,
                          flexShrink: 0,
                        }}
                      />
                    )}
                  </span>
                  <span
                    className="font-mono tabular-nums"
                    style={{ fontSize: 12.5, color: "#ffffff", textAlign: "right", whiteSpace: "nowrap" }}
                  >
                    {run.score}/100
                  </span>
                  <span style={{ textAlign: "right" }}>
                    <VerdictPill status={run.worstVerdict} />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ fontSize: 12, color: "var(--text-faint)" }}>
        Tap any run to open its full performance.
      </div>
    </div>
  );
}
