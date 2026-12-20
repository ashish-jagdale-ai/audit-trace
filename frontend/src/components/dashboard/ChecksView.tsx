/**
 * Full-page Checks view (§3.7.1) with Revolut-style distance-to-threshold bands.
 *
 * Displays all five checks in exception-first order (Red Flag → Watch →
 * Needs source → Pass). Clicking a card selects it and returns to Home detail;
 * "Open proof" opens the slide-over Proof Drawer directly.
 */

import type { ForensicCheckCard } from "../../types/audit";
import { CHECK_FORMULAS, computeThresholdBand, sortChecksExceptionFirst } from "../../lib/audit";
import { PillButton, VERDICT_STYLE, VerdictPill } from "../ui/primitives";

interface ChecksViewProps {
  checks: ForensicCheckCard[];
  onSelectAndGoHome: (check: ForensicCheckCard) => void;
  onOpenProof: (check: ForensicCheckCard) => void;
}

export function ChecksView({ checks, onSelectAndGoHome, onOpenProof }: ChecksViewProps) {
  const ordered = sortChecksExceptionFirst(checks);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 1040 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#ffffff" }}>
          Forensic Checks
        </h1>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
          Ordered exception-first so breached or missing checks always appear at the top.
        </p>
      </div>

      {ordered.length === 0 ? (
        <div className="at-card" style={{ padding: 24, fontSize: 13, color: "var(--text-muted)" }}>
          Run a verification to inspect all five forensic checks.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {ordered.map((check) => {
            const band = computeThresholdBand(check);
            const verdictColor = VERDICT_STYLE[check.status].color;
            const isMissing = check.status === "needs_source";
            const isReverse = check.check_id === "cash_conversion";

            return (
              <div
                key={check.check_id}
                className="at-card at-transition"
                style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => onSelectAndGoHome(check)}
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      textAlign: "left",
                      cursor: "pointer",
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <span style={{ fontSize: 15, fontWeight: 650, color: "#ffffff" }}>
                      {check.title}
                    </span>
                    <span className="font-mono" style={{ fontSize: 11.5, color: "var(--accent-link)" }}>
                      {CHECK_FORMULAS[check.check_id]}
                    </span>
                    <VerdictPill status={check.status} />
                  </button>

                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span
                      className="font-mono tabular-nums"
                      style={{ fontSize: 16, fontWeight: 700, color: verdictColor }}
                    >
                      {check.headline_metric}
                    </span>
                    <PillButton
                      type="button"
                      variant="subtle"
                      size="sm"
                      onClick={() => onOpenProof(check)}
                    >
                      Open proof
                    </PillButton>
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--text-secondary)" }}>
                  {check.summary}
                </p>

                {/* Horizontal threshold band visual */}
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <div
                    style={{
                      position: "relative",
                      height: 8,
                      borderRadius: 999,
                      background: "var(--surface-raised)",
                      overflow: "visible",
                      display: "flex",
                    }}
                  >
                    {isMissing ? (
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          borderRadius: 999,
                          background: "rgba(167, 139, 250, 0.25)",
                          border: "1px dashed var(--needs)",
                        }}
                      />
                    ) : isReverse ? (
                      <>
                        <div style={{ width: "28%", height: "100%", background: "rgba(251,113,133,0.28)", borderRadius: "999px 0 0 999px" }} />
                        <div style={{ width: "17%", height: "100%", background: "rgba(251,191,36,0.28)" }} />
                        <div style={{ width: "55%", height: "100%", background: "rgba(74,222,128,0.28)", borderRadius: "0 999px 999px 0" }} />
                      </>
                    ) : (
                      <>
                        <div style={{ width: `${band.passZonePct}%`, height: "100%", background: "rgba(74,222,128,0.28)", borderRadius: "999px 0 0 999px" }} />
                        {band.watchZonePct > 0 && (
                          <div style={{ width: `${band.watchZonePct}%`, height: "100%", background: "rgba(251,191,36,0.28)" }} />
                        )}
                        <div
                          style={{
                            width: `${100 - band.passZonePct - band.watchZonePct}%`,
                            height: "100%",
                            background: "rgba(251,113,133,0.28)",
                            borderRadius: "0 999px 999px 0",
                          }}
                        />
                      </>
                    )}

                    {!isMissing && (
                      <span
                        style={{
                          position: "absolute",
                          top: -4,
                          left: `${band.markerPct}%`,
                          transform: "translateX(-50%)",
                          width: 4,
                          height: 16,
                          borderRadius: 2,
                          background: verdictColor,
                          boxShadow: "0 0 0 2px var(--surface)",
                        }}
                      />
                    )}
                  </div>

                  <div
                    className="font-mono"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 10.5,
                      color: "var(--text-faint)",
                    }}
                  >
                    <span>{band.leftLabel}</span>
                    <span>{isMissing ? "Source missing from filing" : band.rightLabel}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
