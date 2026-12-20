/**
 * Packets library view (§3.7.2).
 *
 * In demo mode, displays all five built-in corporate filing packets plus upload.
 * In registered account mode, separates the user's own uploaded filings ("My Packets")
 * from the optional "Verified Sample Library".
 */

import { Download, Upload } from "lucide-react";
import type { AuthMode, HistoryRun, RoleLens, SamplePacketInfo } from "../../types/audit";
import { PACKET_SHORT_LABELS, PACKET_TYPE_LABELS, formatShortDate } from "../../lib/audit";
import { Chip, PillButton, VerdictPill } from "../ui/primitives";

interface PacketsViewProps {
  authMode: AuthMode;
  samples: SamplePacketInfo[];
  history: HistoryRun[];
  activePacketId: string | null;
  role: RoleLens;
  isRunning: boolean;
  onRunPacket: (sampleId: string) => void;
  onViewResults: (sampleId: string) => void;
  onOpenHistoryRun: (run: HistoryRun) => void;
  onOpenUpload: () => void;
}

export function PacketsView({
  authMode,
  samples,
  history,
  activePacketId,
  role,
  isRunning,
  onRunPacket,
  onViewResults,
  onOpenHistoryRun,
  onOpenUpload,
}: PacketsViewProps) {
  const isAccount = authMode === "account";
  const uploadedRuns = history.filter((r) => r.source === "upload");

  const renderUploadCard = (minHeight = 190) => (
    <div
      className="at-card"
      style={{
        padding: 15,
        borderStyle: "dashed",
        borderColor: "var(--border-strong)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "flex-start",
        gap: 10,
        minHeight,
      }}
    >
      <Upload size={20} color="var(--accent-link)" />
      <div style={{ fontSize: 14.5, fontWeight: 650, color: "#ffffff" }}>
        Upload your own filing
      </div>
      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: "var(--text-muted)" }}>
        Pair a corporate PDF financial report with its Excel workbook (.xlsx) to run all five checks
        live.
      </p>
      <PillButton
        type="button"
        variant="outline"
        size="sm"
        disabled={role === "reviewer" || isRunning}
        title={role === "reviewer" ? "Reviewer role is read-only" : undefined}
        onClick={onOpenUpload}
      >
        Choose files
      </PillButton>
    </div>
  );

  const renderSampleCards = () =>
    samples.map((pkt) => {
      const isCurrent = activePacketId === pkt.sample_id;
      const lastRun = history.find((r) => r.packetId === pkt.sample_id);
      const shortName = PACKET_SHORT_LABELS[pkt.sample_id] || pkt.title;
      const typeLabel = PACKET_TYPE_LABELS[pkt.sample_id] || pkt.expected_profile;

      return (
        <div
          key={pkt.sample_id}
          className="at-card"
          style={{
            padding: 15,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            borderColor: isCurrent ? "var(--accent)" : "var(--border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14.5, fontWeight: 650, color: "#ffffff" }}>{shortName}</div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                {pkt.company_name} · {pkt.fiscal_period}
              </div>
            </div>
            <Chip>{typeLabel}</Chip>
          </div>

          <div className="font-mono" style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
            Expected: {pkt.badge_summary}
          </div>

          {lastRun && (
            <div className="font-mono tabular-nums" style={{ fontSize: 11.5, color: "var(--accent-link)" }}>
              Last run: {lastRun.score}/100
            </div>
          )}

          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: "var(--text-muted)", flex: 1 }}>
            {pkt.description}
          </p>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 7, paddingTop: 4 }}>
            <PillButton
              type="button"
              variant="blue"
              size="sm"
              disabled={role === "reviewer" || isRunning || !pkt.files_ready}
              title={role === "reviewer" ? "Reviewer role is read-only" : undefined}
              onClick={() => onRunPacket(pkt.sample_id)}
            >
              Run
            </PillButton>
            <PillButton
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => onViewResults(pkt.sample_id)}
            >
              View results
            </PillButton>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, borderTop: "1px solid var(--hairline)", paddingTop: 9, fontSize: 11.5 }}>
            <a
              href={pkt.pdf_url}
              download={pkt.pdf_filename}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent-link)", textDecoration: "none" }}
            >
              <Download size={12} />
              Download PDF
            </a>
            <a
              href={pkt.xlsx_url}
              download={pkt.xlsx_filename}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent-link)", textDecoration: "none" }}
            >
              <Download size={12} />
              Download XLSX
            </a>
          </div>
        </div>
      );
    });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 1040 }}>
      {isAccount ? (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#ffffff" }}>
                My Packets
              </h1>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
                Filings uploaded to your workspace stay isolated to your account.
              </p>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: 10,
              }}
            >
              {renderUploadCard(160)}

              {uploadedRuns.map((run) => (
                <div
                  key={run.id}
                  className="at-card"
                  style={{
                    padding: 15,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14.5, fontWeight: 650, color: "#ffffff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {run.filingName}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                        Uploaded · {formatShortDate(run.timestamp)}
                      </div>
                    </div>
                    <VerdictPill status={run.worstVerdict} />
                  </div>

                  <div className="font-mono tabular-nums" style={{ fontSize: 12, color: "var(--accent-link)" }}>
                    Integrity score: {run.score}/100
                  </div>

                  <div style={{ marginTop: "auto", paddingTop: 6 }}>
                    <PillButton
                      type="button"
                      variant="subtle"
                      size="sm"
                      onClick={() => onOpenHistoryRun(run)}
                    >
                      View results
                    </PillButton>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 8, borderTop: "1px solid var(--hairline)" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, color: "#ffffff" }}>
                Verified Sample Library
              </h2>
              <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
                Optional benchmark corporate filings ready to test anytime.
              </p>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: 10,
              }}
            >
              {renderSampleCards()}
            </div>
          </div>
        </>
      ) : (
        <>
          <div>
            <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#ffffff" }}>Packets</h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
              All five built-in corporate filing packets plus your own PDF + Excel uploads.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 10,
            }}
          >
            {renderSampleCards()}
            {renderUploadCard(190)}
          </div>
        </>
      )}
    </div>
  );
}
