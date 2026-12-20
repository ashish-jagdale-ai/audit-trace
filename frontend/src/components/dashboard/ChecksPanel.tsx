/**
 * Exception-first Checks panel card (§3.5.3).
 *
 * Orders checks Red Flag → Watch → Needs source → Pass so risks can never hide
 * beneath passing checks. Clicking any row updates Performance Detail and Proof.
 */

import type { ForensicCheckCard } from "../../types/audit";
import { sortChecksExceptionFirst } from "../../lib/audit";
import { VerdictPill } from "../ui/primitives";

interface ChecksPanelProps {
  checks: ForensicCheckCard[];
  selectedCheckId: string | null;
  isLoading: boolean;
  highlighted: boolean;
  onSelectCheck: (check: ForensicCheckCard) => void;
  onViewAll: () => void;
}

export function ChecksPanel({
  checks,
  selectedCheckId,
  isLoading,
  highlighted,
  onSelectCheck,
  onViewAll,
}: ChecksPanelProps) {
  const ordered = sortChecksExceptionFirst(checks);

  return (
    <div
      id="dashboard-checks-panel"
      className="at-card at-transition"
      style={{
        flex: "1 1 265px",
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        borderColor: highlighted ? "var(--accent)" : "var(--border)",
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 13.5, fontWeight: 650, color: "#ffffff" }}>Checks</span>
        <button
          type="button"
          onClick={onViewAll}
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

      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="at-skeleton" style={{ height: 38, width: "100%" }} />
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          {ordered.map((check) => {
            const isSelected = selectedCheckId === check.check_id;
            return (
              <button
                key={check.check_id}
                type="button"
                onClick={() => onSelectCheck(check)}
                className="at-transition"
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 9px",
                  borderRadius: 9,
                  border: `1px solid ${isSelected ? "var(--border-strong)" : "transparent"}`,
                  background: isSelected ? "var(--surface-selected)" : "transparent",
                  textAlign: "left",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) e.currentTarget.style.background = "var(--surface-raised)";
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) e.currentTarget.style.background = "transparent";
                }}
              >
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 13,
                    fontWeight: isSelected ? 600 : 500,
                    color: "#ffffff",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {check.title}
                </span>
                <span
                  className="font-mono tabular-nums"
                  style={{ fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}
                >
                  {check.headline_metric}
                </span>
                <VerdictPill status={check.status} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
