/**
 * Upload Filing modal for paired corporate PDF report + Excel `.xlsx` workbook.
 */

import { useEffect, useState } from "react";
import { Upload, X } from "lucide-react";
import { PillButton } from "../ui/primitives";

interface UploadModalProps {
  open: boolean;
  pdfFile: File | null;
  xlsxFile: File | null;
  onSelectPdf: (file: File | null) => void;
  onSelectXlsx: (file: File | null) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function UploadModal({
  open,
  pdfFile,
  xlsxFile,
  onSelectPdf,
  onSelectXlsx,
  onSubmit,
  onClose,
}: UploadModalProps) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleRun = () => {
    if (!pdfFile || !xlsxFile) {
      setError("Please choose a PDF report and an Excel workbook (.xlsx)");
      return;
    }
    if (!pdfFile.name.toLowerCase().endsWith(".pdf") || !xlsxFile.name.toLowerCase().endsWith(".xlsx")) {
      setError("Please choose a PDF report and an Excel workbook (.xlsx)");
      return;
    }
    setError(null);
    onSubmit();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upload filing packet"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 18,
      }}
    >
      <div
        onClick={onClose}
        style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.68)", backdropFilter: "blur(2px)" }}
      />
      <div
        className="at-card"
        style={{
          position: "relative",
          zIndex: 10,
          width: "100%",
          maxWidth: 440,
          padding: 20,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "#ffffff" }}>
            Upload filing
          </h2>
          <button
            type="button"
            aria-label="Close upload dialog"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "1px solid var(--border-strong)",
              borderRadius: 8,
              width: 28,
              height: 28,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--text-secondary)",
              cursor: "pointer",
            }}
          >
            <X size={14} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)", lineHeight: 1.5 }}>
          Select a paired corporate PDF report and its Excel workbook (.xlsx) to run all five
          forensic checks.
        </p>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "11px 13px",
            borderRadius: 9,
            background: "var(--surface-raised)",
            border: "1px dashed var(--border-strong)",
            cursor: "pointer",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <Upload size={14} color="var(--accent-link)" />
            <span style={{ fontSize: 13, color: "#ffffff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {pdfFile ? pdfFile.name : "Choose PDF report (.pdf)"}
            </span>
          </span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              if (f && !f.name.toLowerCase().endsWith(".pdf")) {
                setError("Please choose a PDF report and an Excel workbook (.xlsx)");
              } else {
                setError(null);
                onSelectPdf(f);
              }
            }}
          />
        </label>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "11px 13px",
            borderRadius: 9,
            background: "var(--surface-raised)",
            border: "1px dashed var(--border-strong)",
            cursor: "pointer",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <Upload size={14} color="var(--accent-link)" />
            <span style={{ fontSize: 13, color: "#ffffff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {xlsxFile ? xlsxFile.name : "Choose Excel workbook (.xlsx)"}
            </span>
          </span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              if (f && !f.name.toLowerCase().endsWith(".xlsx")) {
                setError("Please choose a PDF report and an Excel workbook (.xlsx)");
              } else {
                setError(null);
                onSelectXlsx(f);
              }
            }}
          />
        </label>

        {error && (
          <div style={{ fontSize: 12.5, color: "var(--red)" }}>{error}</div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
          <PillButton type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </PillButton>
          <PillButton type="button" variant="blue" size="sm" onClick={handleRun}>
            Run verification
          </PillButton>
        </div>
      </div>
    </div>
  );
}
