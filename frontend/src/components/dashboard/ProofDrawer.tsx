/**
 * Proof Drawer & reusable ProofContent component (§3.5.4 & §3.7.3).
 *
 * Slide-over ~480px right drawer with Esc/backdrop close, line-numbered wrapped
 * Python code + Copy button, stdout, live `/api/workbook-slice` Excel mini-grid
 * with `fx` formula bar, verbatim UTF-8 `₹` PDF quotes, clickable evidence chips,
 * and role-aware defaults (Investor collapses code; Analyst opens grid).
 */

import { useEffect, useRef, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { fetchWorkbookSlice } from "../../api/client";
import type { ForensicCheckCard, RoleLens, WorkbookSlice } from "../../types/audit";
import { Chip, VERDICT_STYLE, VerdictPill } from "../ui/primitives";

interface ProofContentProps {
  check: ForensicCheckCard;
  sampleId: string | null;
  auditId: string | null;
  role: RoleLens;
  initialFocusCoord?: string | null;
}

export function ProofContent({
  check,
  sampleId,
  auditId,
  role,
  initialFocusCoord,
}: ProofContentProps) {
  const citations = check.proof.excel_citations;
  const [activeCitIdx, setActiveCitIdx] = useState(0);
  const [showCode, setShowCode] = useState(role !== "investor");
  const [showGrid, setShowGrid] = useState(true);
  const [copied, setCopied] = useState(false);
  const [slice, setSlice] = useState<WorkbookSlice | null>(null);
  const [sliceLoading, setSliceLoading] = useState(false);
  const [sliceError, setSliceError] = useState<string | null>(null);
  const quoteRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    setShowCode(role !== "investor");
    setShowGrid(role === "analyst" ? true : true);
    setCopied(false);
    if (initialFocusCoord) {
      const idx = citations.findIndex((c) => c.coordinate === initialFocusCoord);
      setActiveCitIdx(idx >= 0 ? idx : 0);
    } else {
      setActiveCitIdx(0);
    }
  }, [check.check_id, role, initialFocusCoord]);

  const activeCit = citations[activeCitIdx] ?? citations[0] ?? null;
  const citedCoords = new Set(citations.map((c) => c.coordinate));

  useEffect(() => {
    if (!activeCit || (!sampleId && !auditId)) {
      setSlice(null);
      return;
    }
    let cancelled = false;
    setSliceLoading(true);
    setSliceError(null);

    fetchWorkbookSlice({
      sheet: activeCit.sheet,
      cell: activeCit.cell,
      sampleId,
      auditId,
      radius: 3,
    })
      .then((data) => {
        if (!cancelled) setSlice(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setSliceError(err.message);
      })
      .finally(() => {
        if (!cancelled) setSliceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [check.check_id, activeCit?.sheet, activeCit?.cell, sampleId, auditId]);

  const codeLines = (check.proof.python_code || "# No executed code recorded.").split("\n");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(check.proof.python_code || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Summary */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--text-secondary)" }}>
          {check.summary}
        </p>
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
          Threshold: <span className="font-mono" style={{ color: "var(--text-secondary)" }}>{check.threshold_rule}</span>
        </div>
      </div>

      {/* Evidence chips row */}
      {(citations.length > 0 || check.proof.pdf_citations.length > 0) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {citations.map((cit, idx) => (
            <button
              key={`${cit.coordinate}-${idx}`}
              type="button"
              onClick={() => {
                setActiveCitIdx(idx);
                setShowGrid(true);
              }}
              style={{
                background: idx === activeCitIdx ? "var(--accent)" : "#1a1d29",
                border: `1px solid ${idx === activeCitIdx ? "var(--accent)" : "var(--border-strong)"}`,
                color: idx === activeCitIdx ? "#ffffff" : "var(--text-secondary)",
                borderRadius: 6,
                padding: "3px 8px",
                fontSize: 11,
                cursor: "pointer",
              }}
              className="font-mono"
            >
              {cit.coordinate}
            </button>
          ))}
          {check.proof.pdf_citations.map((cit, idx) => (
            <button
              key={`page-chip-${cit.page}-${idx}`}
              type="button"
              onClick={() => {
                const el = quoteRefs.current[idx];
                if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
              style={{
                background: "#1a1d29",
                border: "1px solid var(--border-strong)",
                color: "var(--accent-link)",
                borderRadius: 6,
                padding: "3px 8px",
                fontSize: 11,
                cursor: "pointer",
              }}
              className="font-mono"
            >
              [Page {cit.page}]
            </button>
          ))}
        </div>
      )}

      {/* Executed Python + stdout */}
      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              letterSpacing: "0.06em",
              color: "var(--text-muted)",
              textTransform: "uppercase",
            }}
          >
            Executed Python
          </span>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {role === "investor" && (
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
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
                {showCode ? "Hide proof" : "Show proof"}
              </button>
            )}
            {showCode && check.proof.python_code && (
              <button
                type="button"
                onClick={handleCopy}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  background: "var(--surface-raised)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: 6,
                  padding: "3px 9px",
                  fontSize: 11.5,
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                }}
              >
                {copied ? <Check size={12} style={{ color: "var(--pass)" }} /> : <Copy size={12} />}
                {copied ? "Copied" : "Copy"}
              </button>
            )}
          </div>
        </div>

        {showCode ? (
          <>
            <div
              className="at-code-scroll"
              style={{
                background: "var(--surface-proof)",
                border: "1px solid var(--border)",
                borderRadius: 9,
                padding: "10px 12px",
                maxHeight: 260,
                overflowY: "auto",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {codeLines.map((line, i) => (
                  <div
                    key={i}
                    className="font-mono"
                    style={{ display: "flex", gap: 12, fontSize: 11.5, lineHeight: 1.55 }}
                  >
                    <span
                      style={{
                        color: "var(--text-faint)",
                        userSelect: "none",
                        minWidth: 18,
                        textAlign: "right",
                        flexShrink: 0,
                      }}
                    >
                      {i + 1}
                    </span>
                    <span
                      style={{
                        color: "var(--code)",
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        flex: 1,
                      }}
                    >
                      {line || " "}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  letterSpacing: "0.06em",
                  color: "var(--text-muted)",
                  textTransform: "uppercase",
                  marginBottom: 6,
                }}
              >
                stdout
              </div>
              <pre
                className="at-code-scroll font-mono"
                style={{
                  margin: 0,
                  background: "var(--surface-proof)",
                  border: "1px solid var(--border)",
                  borderRadius: 9,
                  padding: "10px 12px",
                  fontSize: 11.5,
                  lineHeight: 1.55,
                  color: "var(--pass)",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  maxHeight: 190,
                  overflowY: "auto",
                }}
              >
                {check.proof.python_stdout || "(no stdout output)"}
              </pre>
            </div>
          </>
        ) : (
          <div
            style={{
              background: "var(--surface-raised)",
              border: "1px solid var(--border)",
              borderRadius: 9,
              padding: "10px 12px",
              fontSize: 12,
              color: "var(--text-muted)",
            }}
          >
            Proof code hidden in Investor view. Click &ldquo;Show proof&rdquo; to inspect.
          </div>
        )}
      </section>

      {/* Excel evidence + fx formula bar + mini-grid */}
      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              letterSpacing: "0.06em",
              color: "var(--text-muted)",
              textTransform: "uppercase",
            }}
          >
            Excel evidence
          </span>
          {citations.length > 0 && (
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--accent-link)",
                fontSize: 12,
                cursor: "pointer",
                padding: 0,
              }}
            >
              {showGrid ? "Hide grid" : "Show grid"}
            </button>
          )}
        </div>

        {citations.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
            No Excel cells cited for this check.
          </div>
        ) : (
          <>
            {activeCit && (
              <div
                className="font-mono"
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: "var(--surface-proof)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: 9,
                  overflow: "hidden",
                  fontSize: 11.5,
                }}
              >
                <span
                  style={{
                    padding: "7px 10px",
                    background: "var(--surface-raised)",
                    borderRight: "1px solid var(--border)",
                    color: "#ffffff",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  {activeCit.coordinate}
                </span>
                <span
                  style={{
                    padding: "7px 8px",
                    color: "var(--accent-link)",
                    fontStyle: "italic",
                    fontWeight: 700,
                    borderRight: "1px solid var(--border)",
                  }}
                >
                  fx
                </span>
                <span
                  style={{
                    flex: 1,
                    padding: "7px 10px",
                    color: "var(--text-secondary)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {activeCit.formula || activeCit.value}
                </span>
                <span
                  className="tabular-nums"
                  style={{
                    padding: "7px 10px",
                    borderLeft: "1px solid var(--border)",
                    color: "#ffffff",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  = {activeCit.value}
                </span>
              </div>
            )}

            {showGrid && (
              <>
                {sliceLoading ? (
                  <div className="at-skeleton" style={{ height: 120, width: "100%" }} />
                ) : slice && slice.rows.length > 0 ? (
                  <div
                    className="at-code-scroll"
                    style={{
                      overflowX: "auto",
                      border: "1px solid var(--border)",
                      borderRadius: 9,
                      background: "var(--surface-proof)",
                    }}
                  >
                    <table
                      className="font-mono"
                      style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}
                    >
                      <thead>
                        <tr style={{ background: "var(--surface-raised)", borderBottom: "1px solid var(--border)" }}>
                          <th style={{ padding: "6px 8px", color: "var(--text-faint)", borderRight: "1px solid var(--hairline)", textAlign: "center" }}>
                            #
                          </th>
                          {slice.columns.map((col) => (
                            <th
                              key={col}
                              style={{
                                padding: "6px 10px",
                                color: "var(--text-muted)",
                                fontWeight: 600,
                                textAlign: "left",
                                borderRight: "1px solid var(--hairline)",
                                whiteSpace: "nowrap",
                              }}
                            >
                              <span style={{ color: "var(--accent-link)", marginRight: 5 }}>{col}</span>
                              {slice.column_headers[col] !== col ? slice.column_headers[col] : ""}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {slice.rows.map((row) => (
                          <tr key={row.row_number} style={{ borderBottom: "1px solid var(--hairline)" }}>
                            <td
                              className="tabular-nums"
                              style={{
                                padding: "6px 8px",
                                color: "var(--text-faint)",
                                textAlign: "center",
                                background: "var(--surface-raised)",
                                borderRight: "1px solid var(--hairline)",
                              }}
                            >
                              {row.row_number}
                            </td>
                            {row.cells.map((cell) => {
                              const isCited = citedCoords.has(cell.coordinate);
                              const isActive = activeCit?.coordinate === cell.coordinate;
                              const accentColor = VERDICT_STYLE[check.status].color;
                              return (
                                <td
                                  key={cell.coordinate}
                                  title={
                                    cell.formula
                                      ? `${cell.coordinate}: ${cell.formula} = ${cell.display}`
                                      : `${cell.coordinate}: ${cell.display}`
                                  }
                                  className={cell.is_numeric ? "tabular-nums" : ""}
                                  style={{
                                    padding: "6px 10px",
                                    textAlign: cell.is_numeric ? "right" : "left",
                                    color: isCited ? "#ffffff" : "var(--text-secondary)",
                                    fontWeight: isCited ? 600 : 400,
                                    whiteSpace: "nowrap",
                                    borderRight: "1px solid var(--hairline)",
                                    outline: isActive
                                      ? "2px solid var(--accent)"
                                      : isCited
                                        ? `1px solid ${accentColor}`
                                        : "none",
                                    outlineOffset: -1,
                                    background: isActive
                                      ? "rgba(79, 107, 255, 0.16)"
                                      : isCited
                                        ? VERDICT_STYLE[check.status].bg
                                        : "transparent",
                                  }}
                                >
                                  {cell.display || "—"}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : sliceError ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{sliceError}</div>
                ) : null}
              </>
            )}
          </>
        )}
      </section>

      {/* PDF evidence */}
      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span
          style={{
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: "0.06em",
            color: "var(--text-muted)",
            textTransform: "uppercase",
          }}
        >
          PDF evidence
        </span>

        {check.proof.pdf_citations.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
            No PDF quotes cited for this check.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {check.proof.pdf_citations.map((cit, idx) => (
              <div
                key={`${cit.page}-${idx}`}
                ref={(el) => {
                  quoteRefs.current[idx] = el;
                }}
                style={{
                  background: "var(--surface-proof)",
                  border: "1px solid var(--border)",
                  borderRadius: 9,
                  padding: "11px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 7,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: "#ffffff" }}>
                    {cit.section}
                  </span>
                  <Chip className="font-mono">[Page {cit.page}]</Chip>
                </div>
                <p
                  style={{
                    margin: 0,
                    paddingLeft: 10,
                    borderLeft: "2px solid var(--accent)",
                    fontSize: 12.5,
                    lineHeight: 1.55,
                    color: "var(--text-secondary)",
                    fontStyle: "italic",
                  }}
                >
                  &ldquo;{cit.quote}&rdquo;
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface ProofDrawerProps {
  open: boolean;
  check: ForensicCheckCard | null;
  sampleId: string | null;
  auditId: string | null;
  role: RoleLens;
  initialFocusCoord?: string | null;
  onClose: () => void;
}

export function ProofDrawer({
  open,
  check,
  sampleId,
  auditId,
  role,
  initialFocusCoord,
  onClose,
}: ProofDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !check) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${check.title} proof drawer`}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        display: "flex",
        justifyContent: "flex-end",
      }}
    >
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0, 0, 0, 0.65)",
          backdropFilter: "blur(2px)",
        }}
      />
      <aside
        className="at-drawer-enter at-code-scroll"
        style={{
          position: "relative",
          zIndex: 10,
          width: "100%",
          maxWidth: 480,
          height: "100%",
          background: "var(--surface)",
          borderLeft: "1px solid var(--border-strong)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            padding: "16px 18px",
            borderBottom: "1px solid var(--hairline)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#ffffff" }}>
              {check.title}
            </h2>
            <VerdictPill status={check.status} />
          </div>
          <button
            type="button"
            aria-label="Close proof drawer"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "1px solid var(--border-strong)",
              borderRadius: 8,
              width: 30,
              height: 30,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--text-secondary)",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="at-code-scroll" style={{ flex: 1, overflowY: "auto", padding: "18px 18px 28px" }}>
          <ProofContent
            check={check}
            sampleId={sampleId}
            auditId={auditId}
            role={role}
            initialFocusCoord={initialFocusCoord}
          />
        </div>
      </aside>
    </div>
  );
}
