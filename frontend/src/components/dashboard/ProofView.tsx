/**
 * Full-page Proof view (§3.7.3) with check selector row + live SSE Trace Console.
 */

import type { AuditReport, AuditTraceStep, ForensicCheckCard, RoleLens } from "../../types/audit";
import { sortChecksExceptionFirst } from "../../lib/audit";
import { VerdictPill } from "../ui/primitives";
import { ProofContent } from "./ProofDrawer";
import { TraceConsole } from "./TraceConsole";

interface ProofViewProps {
  report: AuditReport | null;
  selectedCheck: ForensicCheckCard | null;
  role: RoleLens;
  traceSteps: AuditTraceStep[];
  isRunning: boolean;
  onSelectCheck: (check: ForensicCheckCard) => void;
}

export function ProofView({
  report,
  selectedCheck,
  role,
  traceSteps,
  isRunning,
  onSelectCheck,
}: ProofViewProps) {
  const ordered = report ? sortChecksExceptionFirst(report.checks) : [];
  const active = selectedCheck ?? ordered[0] ?? null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 1040 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#ffffff" }}>Proof</h1>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
          Executed Python, Excel cell coordinates, formulas, and verbatim PDF citations.
        </p>
      </div>

      <TraceConsole steps={traceSteps} isRunning={isRunning} defaultOpen={isRunning} />

      {!report || !active ? (
        <div className="at-card" style={{ padding: 24, fontSize: 13, color: "var(--text-muted)" }}>
          Run a verification first to inspect its proof layers.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {ordered.map((chk) => {
              const isSelected = chk.check_id === active.check_id;
              return (
                <button
                  key={chk.check_id}
                  type="button"
                  onClick={() => onSelectCheck(chk)}
                  className="at-pill-btn"
                  style={{
                    padding: "6px 12px",
                    fontSize: 12,
                    background: isSelected ? "var(--surface-selected)" : "var(--surface-raised)",
                    border: `1px solid ${isSelected ? "var(--accent)" : "var(--border-strong)"}`,
                    color: isSelected ? "#ffffff" : "var(--text-secondary)",
                  }}
                >
                  <span>{chk.title}</span>
                  <VerdictPill status={chk.status} />
                </button>
              );
            })}
          </div>

          <div className="at-card" style={{ padding: 18 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, paddingBottom: 14, marginBottom: 16, borderBottom: "1px solid var(--hairline)" }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#ffffff" }}>
                  {active.title}
                </h2>
                <VerdictPill status={active.status} />
              </div>
              <span className="font-mono tabular-nums" style={{ fontSize: 16, fontWeight: 700, color: "#ffffff" }}>
                {active.headline_metric}
              </span>
            </div>

            <ProofContent
              check={active}
              sampleId={report.sample_id ?? null}
              auditId={report.audit_id}
              role={role}
            />
          </div>
        </>
      )}
    </div>
  );
}
