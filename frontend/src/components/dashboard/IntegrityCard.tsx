/**
 * Integrity Score Card with custom 5-point area chart (§3.5.2).
 *
 * Aligns all five dots, hover guide line, optional analyst value labels, and
 * x-axis labels on exact 5-column centers (`10%`, `30%`, `50%`, `70%`, `90%`)
 * so dots stay perfectly round and centered over their labels at any width.
 */

import { useState, type MouseEvent, type TouchEvent } from "react";
import type { AuditReport, ForensicCheckCard, RoleLens } from "../../types/audit";
import {
  CHECK_SHORT_LABELS,
  PACKET_SHORT_LABELS,
  computeCheckChartY,
  computeIntegrityScore,
  getVerdictSummaryLine,
  orderChecksCanonical,
} from "../../lib/audit";
import { Chip } from "../ui/primitives";

interface IntegrityCardProps {
  report: AuditReport | null;
  role: RoleLens;
  isLoading: boolean;
  onSelectCheck: (check: ForensicCheckCard) => void;
}

export function IntegrityCard({ report, role, isLoading, onSelectCheck }: IntegrityCardProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (isLoading) {
    return (
      <div className="at-card" style={{ flex: "2 1 290px", padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="at-skeleton" style={{ height: 18, width: 140 }} />
        <div className="at-skeleton" style={{ height: 42, width: 160 }} />
        <div className="at-skeleton" style={{ height: 96, width: "100%" }} />
      </div>
    );
  }

  if (!report || report.checks.length === 0) {
    return (
      <div
        className="at-card"
        style={{
          flex: "2 1 300px",
          padding: 18,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 8,
          minWidth: 0,
        }}
      >
        <span style={{ fontSize: 14.5, fontWeight: 650, color: "#ffffff" }}>Run incomplete</span>
        <span style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.5 }}>
          Verification has not completed for this filing. No integrity score or verdict is available
          yet.
        </span>
      </div>
    );
  }

  const score = computeIntegrityScore(report);
  const es = report.executive_summary;
  const packetName =
    (report.sample_id && PACKET_SHORT_LABELS[report.sample_id]) || report.company_name;

  const deltaMeta =
    es.red_flag_count > 0
      ? {
          text: `▼ ${es.red_flag_count} red flag${es.red_flag_count > 1 ? "s" : ""}`,
          color: "var(--red)",
        }
      : es.watch_count > 0 || (es.needs_source_count ?? 0) > 0
        ? {
            text:
              es.watch_count > 0
                ? `● ${es.watch_count} watch`
                : `● ${es.needs_source_count} needs source`,
            color: es.watch_count > 0 ? "var(--watch)" : "var(--needs)",
          }
        : es.pass_count > 0
          ? { text: "▲ verified clean", color: "var(--pass)" }
          : { text: "● pending", color: "var(--text-muted)" };

  const ordered = orderChecksCanonical(report.checks);
  const count = Math.max(ordered.length, 1);
  const points = ordered.map((check, i) => {
    const xPct = ordered.length > 0 ? ((i * 2 + 1) / (count * 2)) * 100 : 50;
    const xSvg = (xPct / 100) * 500;
    const health = computeCheckChartY(check);
    const y = Math.round(90 - (health / 100) * 76);
    return { xPct, xSvg, y, check };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.xSvg} ${pt.y}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].xSvg} 100 L ${points[0].xSvg} 100 Z`
      : "";

  const snapIndex = (clientX: number, rect: DOMRect) => {
    const relPct = (clientX - rect.left) / Math.max(rect.width, 1);
    const idx = Math.floor(relPct * points.length);
    return Math.max(0, Math.min(points.length - 1, idx));
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!points.length) return;
    setHoverIdx(snapIndex(e.clientX, e.currentTarget.getBoundingClientRect()));
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (!points.length || !e.touches[0]) return;
    setHoverIdx(snapIndex(e.touches[0].clientX, e.currentTarget.getBoundingClientRect()));
  };

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;
  const totalChecks = Math.max(report.checks.length, 5);

  return (
    <div
      className="at-card"
      style={{
        flex: "2 1 300px",
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 13.5, fontWeight: 500, color: "var(--text-secondary)" }}>
          Integrity score
        </span>
        <Chip>{packetName}</Chip>
      </div>

      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <span className="font-mono tabular-nums" style={{ fontSize: 36, fontWeight: 800, color: "#ffffff", lineHeight: 1 }}>
            {score}
          </span>
          <span className="font-mono tabular-nums" style={{ fontSize: 16, color: "var(--text-muted)", marginLeft: 3 }}>
            /100
          </span>
        </div>

        <span className="font-mono" style={{ fontSize: 12, fontWeight: 600, color: deltaMeta.color }}>
          {deltaMeta.text}
        </span>
      </div>

      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{getVerdictSummaryLine(report)}</div>

      {/* Segmented verdict bar */}
      <div
        style={{
          display: "flex",
          gap: 3,
          height: 8,
          borderRadius: 5,
          overflow: "hidden",
          background: "var(--surface-raised)",
          margin: "2px 0 4px",
        }}
      >
        {es.pass_count > 0 && (
          <div style={{ width: `${(es.pass_count / totalChecks) * 100}%`, background: "var(--pass)", borderRadius: 4 }} />
        )}
        {es.watch_count > 0 && (
          <div style={{ width: `${(es.watch_count / totalChecks) * 100}%`, background: "var(--watch)", borderRadius: 4 }} />
        )}
        {(es.needs_source_count ?? 0) > 0 && (
          <div
            style={{
              width: `${((es.needs_source_count ?? 0) / totalChecks) * 100}%`,
              background: "var(--needs)",
              borderRadius: 4,
            }}
          />
        )}
        {es.red_flag_count > 0 && (
          <div style={{ width: `${(es.red_flag_count / totalChecks) * 100}%`, background: "var(--red)", borderRadius: 4 }} />
        )}
      </div>

      {/* Full-width 5-column aligned area chart */}
      <div style={{ position: "relative", paddingTop: 20 }}>
        {hovered && (
          <div
            className="font-mono tabular-nums"
            style={{
              position: "absolute",
              top: -4,
              left: `${Math.min(84, Math.max(16, hovered.xPct))}%`,
              transform: "translateX(-50%)",
              background: "var(--surface-selected)",
              border: "1px solid var(--border-strong)",
              borderRadius: 8,
              padding: "4px 9px",
              fontSize: 11.5,
              color: "#ffffff",
              whiteSpace: "nowrap",
              pointerEvents: "none",
              zIndex: 10,
              boxShadow: "0 8px 20px rgba(0,0,0,0.45)",
            }}
          >
            {hovered.check.title}: {hovered.check.headline_metric}
          </div>
        )}

        <div
          className="w-full"
          style={{ position: "relative", width: "100%", height: 106, cursor: "pointer" }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          onTouchMove={handleTouchMove}
          onTouchEnd={() => setHoverIdx(null)}
          onClick={() => {
            if (hovered) onSelectCheck(hovered.check);
          }}
        >
          <svg
            viewBox="0 0 500 100"
            preserveAspectRatio="none"
            className="w-full"
            style={{ width: "100%", height: "100%", display: "block" }}
          >
            <defs>
              <linearGradient id="atAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(79, 107, 255, 0.45)" />
                <stop offset="100%" stopColor="rgba(79, 107, 255, 0)" />
              </linearGradient>
            </defs>

            <line x1="0" y1="20" x2="500" y2="20" stroke="#1e2231" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <line
              x1="0"
              y1="52"
              x2="500"
              y2="52"
              stroke="#1e2231"
              strokeWidth="1"
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
            <line x1="0" y1="84" x2="500" y2="84" stroke="#1e2231" strokeWidth="1" vectorEffect="non-scaling-stroke" />

            {areaPath && <path d={areaPath} fill="url(#atAreaGrad)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="var(--accent-light)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {hovered && (
            <div
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: `${hovered.xPct}%`,
                width: 1,
                transform: "translateX(-0.5px)",
                background: "var(--accent-light)",
                opacity: 0.7,
                pointerEvents: "none",
              }}
            />
          )}

          {points.map((pt, idx) => {
            const isHov = idx === hoverIdx;
            const size = isHov ? 11 : 7;
            return (
              <div key={pt.check.check_id}>
                <div
                  style={{
                    position: "absolute",
                    left: `${pt.xPct}%`,
                    top: `${pt.y}%`,
                    width: size,
                    height: size,
                    borderRadius: "50%",
                    transform: "translate(-50%, -50%)",
                    background: "#ffffff",
                    border: `${isHov ? 2.5 : 1.75}px solid var(--accent)`,
                    boxShadow: isHov ? "0 0 0 3px rgba(79, 107, 255, 0.25)" : "none",
                    pointerEvents: "none",
                    transition: "width 120ms ease, height 120ms ease",
                  }}
                />
                {role === "analyst" && (
                  <span
                    className="font-mono tabular-nums"
                    style={{
                      position: "absolute",
                      left: `${pt.xPct}%`,
                      top: `calc(${pt.y}% - 18px)`,
                      transform: "translateX(-50%)",
                      fontSize: 9.5,
                      color: "#c9ccd6",
                      whiteSpace: "nowrap",
                      pointerEvents: "none",
                    }}
                  >
                    {pt.check.headline_metric}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
            marginTop: 8,
            fontSize: 10.5,
            color: "var(--text-faint)",
            gap: 4,
          }}
        >
          {ordered.map((c) => (
            <span
              key={c.check_id}
              style={{
                textAlign: "center",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {CHECK_SHORT_LABELS[c.check_id]}
            </span>
          ))}
        </div>
      </div>

      <div style={{ fontSize: 11, color: "var(--text-faint)" }}>
        Move your cursor over the graph to see each check&apos;s value.
      </div>
    </div>
  );
}
