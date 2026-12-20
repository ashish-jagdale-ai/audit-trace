/**
 * Inline Performance Detail + Proof card on Home view (§3.5.4).
 *
 * Displays selected check header, hairline evidence rows, inline dark proof
 * snippet (collapsed by default in Investor role), clickable evidence chips,
 * and "Open proof drawer" trigger.
 */

import { useEffect, useState } from "react";
import type { ForensicCheckCard, RoleLens } from "../../types/audit";
import { Chip, PillButton, VerdictPill } from "../ui/primitives";

interface PerformanceDetailProps {
  check: ForensicCheckCard | null;
  role: RoleLens;
  onOpenDrawer: (focusCell?: string) => void;
}

export function PerformanceDetail({ check, role, onOpenDrawer }: PerformanceDetailProps) {
  const [proofExpanded, setProofExpanded] = useState(role !== "investor");

  useEffect(() => {
    setProofExpanded(role !== "investor");
  }, [role, check?.check_id]);

  if (!check) return null;

  const isMissing = check.status === "needs_source";
  const firstPdf = check.proof.pdf_citations[0];

  const evidenceRows: { label: string; value: string }[] = isMissing
    ? [
        { label: "Required source", value: "Footnote disclosure not found in filing" },
        { label: "Threshold", value: check.threshold_rule },
        {
          label: "Source note",
          value: firstPdf ? `${firstPdf.section} [Page ${firstPdf.page}]` : "Disclosure absent from interim filing",
        },
      ]
    : [
        ...check.key_metrics.map((m) => ({ label: m.label, value: m.value })),
        { label: "Threshold", value: check.threshold_rule },
        ...(firstPdf
          ? [{ label: "Source", value: `${firstPdf.section} [Page ${firstPdf.page}]` }]
          : []),
      ];

  return (
    <div id="dashboard-performance-detail" className="at-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header row */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 650, color: "#ffffff" }}>
            {check.title}
          </h3>
          <VerdictPill status={check.status} />
        </div>
        <span className="font-mono tabular-nums" style={{ fontSize: 15, fontWeight: 700, color: "#ffffff" }}>
          {check.headline_metric}
        </span>
      </div>

      <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--text-secondary)" }}>
        {check.summary}
      </p>

      {/* Hairline evidence rows */}
      <div style={{ borderTop: "1px solid var(--hairline)" }}>
        {evidenceRows.map((row, idx) => (
          <div
            key={`${row.label}-${idx}`}
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: 16,
              padding: "9px 2px",
              borderBottom: "1px solid var(--hairline)",
              fontSize: 12.5,
            }}
          >
            <span style={{ color: "var(--text-muted)" }}>{row.label}</span>
            <span
              className="font-mono tabular-nums"
              style={{ color: "var(--text-primary)", textAlign: "right", maxWidth: "68%" }}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>

      {/* Inline Proof Panel */}
      <div
        style={{
          background: "var(--surface-proof)",
          border: "1px solid var(--border)",
          borderRadius: 9,
          padding: "11px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              letterSpacing: "0.06em",
              color: "var(--text-muted)",
              textTransform: "uppercase",
            }}
          >
            PROOF · EXECUTED PYTHON
          </span>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {role === "investor" && (
              <button
                type="button"
                onClick={() => setProofExpanded((v) => !v)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--accent-link)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                {proofExpanded ? "Hide proof" : "Show proof"}
              </button>
            )}
            <PillButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenDrawer()}
              style={{ borderColor: "var(--accent)", color: "var(--accent-link)" }}
            >
              Open proof drawer
            </PillButton>
          </div>
        </div>

        {proofExpanded && (
          <>
            <pre
              className="at-code-scroll font-mono"
              style={{
                margin: 0,
                fontSize: 11.5,
                lineHeight: 1.55,
                color: "var(--code)",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                maxHeight: 180,
                overflowY: "auto",
              }}
            >
              {check.proof.python_code || "# No executed code recorded."}
            </pre>

            {check.proof.python_stdout && (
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
                  maxHeight: 130,
                  overflowY: "auto",
                }}
              >
                {check.proof.python_stdout}
              </pre>
            )}
          </>
        )}

        {/* Evidence chips */}
        {(check.proof.excel_citations.length > 0 || check.proof.pdf_citations.length > 0) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {check.proof.excel_citations.map((cit, idx) => (
              <button
                key={`${cit.coordinate}-${idx}`}
                type="button"
                onClick={() => onOpenDrawer(cit.coordinate)}
                style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer" }}
              >
                <Chip className="font-mono">{cit.coordinate}</Chip>
              </button>
            ))}
            {check.proof.pdf_citations.map((cit, idx) => (
              <button
                key={`p-${cit.page}-${idx}`}
                type="button"
                onClick={() => onOpenDrawer()}
                style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer" }}
              >
                <Chip className="font-mono">[Page {cit.page}]</Chip>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
