/**
 * Dual filing upload zones and 1-click sample packet launcher.
 *
 * Lets analysts drag-and-drop or browse paired corporate filings (`.pdf` + `.xlsx`)
 * or instantly run either built-in demo packet (`ApexNova FY26` anomalies case or
 * `Veritas FY26` clean control case), with direct links to download sample files.
 */

import { useRef, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Play,
  Square,
  Upload,
  X,
} from "lucide-react";
import type { SamplePacketInfo } from "../types/audit";

interface UploadAndSampleBarProps {
  samples: SamplePacketInfo[];
  pdfFile: File | null;
  xlsxFile: File | null;
  activeSampleId: string | null;
  isRunning: boolean;
  onSelectPdf: (file: File | null) => void;
  onSelectXlsx: (file: File | null) => void;
  onRunUpload: () => void;
  onRunSample: (sampleId: string) => void;
  onCancel: () => void;
}

interface DropZoneProps {
  accept: string;
  extension: ".pdf" | ".xlsx";
  title: string;
  helper: string;
  file: File | null;
  disabled: boolean;
  icon: "pdf" | "xlsx";
  onSelect: (file: File | null) => void;
}

function FileDropZone({
  accept,
  extension,
  title,
  helper,
  file,
  disabled,
  icon,
  onSelect,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const acceptFile = (candidate: File | undefined) => {
    if (!candidate) return;
    if (!candidate.name.toLowerCase().endsWith(extension)) {
      setLocalError(`Select a ${extension} file.`);
      return;
    }
    setLocalError(null);
    onSelect(candidate);
  };

  const IconComponent = icon === "pdf" ? FileText : FileSpreadsheet;

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (disabled) return;
          acceptFile(e.dataTransfer.files[0]);
        }}
        className={`transition-surface group flex w-full items-center gap-3.5 rounded-lg border px-4 py-3.5 text-left ${
          isDragging
            ? "border-ink bg-parchment"
            : file
              ? "border-ink/40 bg-parchment/70"
              : "border-dashed border-line-strong bg-canvas hover:border-ink/60 hover:bg-parchment/50"
        } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
      >
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md border ${
            file
              ? "border-ink bg-ink text-white"
              : "border-line bg-surface text-ink-secondary group-hover:text-ink"
          }`}
        >
          {file ? <IconComponent className="h-5 w-5" /> : <Upload className="h-4.5 w-4.5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-ink">
            {file ? file.name : title}
          </div>
          <div className="truncate text-sm text-ink-muted">
            {file ? `${(file.size / 1024).toFixed(1)} KB ready` : helper}
          </div>
        </div>
        {file && !disabled && (
          <span
            role="button"
            tabIndex={0}
            aria-label={`Remove ${file.name}`}
            onClick={(e) => {
              e.stopPropagation();
              setLocalError(null);
              onSelect(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onSelect(null);
              }
            }}
            className="transition-surface rounded p-1 text-ink-muted hover:bg-surface hover:text-ink"
          >
            <X className="h-4 w-4" />
          </span>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          acceptFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {localError && <span className="text-xs font-medium text-flag">{localError}</span>}
    </div>
  );
}

export function UploadAndSampleBar({
  samples,
  pdfFile,
  xlsxFile,
  activeSampleId,
  isRunning,
  onSelectPdf,
  onSelectXlsx,
  onRunUpload,
  onRunSample,
  onCancel,
}: UploadAndSampleBarProps) {
  const canRunUpload = Boolean(pdfFile && xlsxFile && !isRunning);

  return (
    <section
      aria-label="Filing upload and demo packets"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Verify corporate filings with deterministic Python
            </h1>
            <p className="text-sm text-ink-secondary max-w-[65ch]">
              Upload a paired narrative PDF report and Excel workbook. Every ratio, variance, and footnote reconciliation is executed in Python and cited to exact cells and pages.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FileDropZone
              accept=".pdf,application/pdf"
              extension=".pdf"
              title="PDF financial report"
              helper="Quarterly, annual, or DRHP"
              file={pdfFile}
              disabled={isRunning}
              icon="pdf"
              onSelect={onSelectPdf}
            />
            <FileDropZone
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              extension=".xlsx"
              title="Excel workbook (.xlsx)"
              helper="P&L, Balance Sheet, Cash Flow"
              file={xlsxFile}
              disabled={isRunning}
              icon="xlsx"
              onSelect={onSelectXlsx}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={!canRunUpload}
              onClick={onRunUpload}
              className="transition-surface inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              {isRunning && !activeSampleId ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              Run forensic audit
            </button>

            {isRunning && (
              <button
                type="button"
                onClick={onCancel}
                className="transition-surface inline-flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-sm font-medium text-ink-secondary hover:bg-parchment hover:text-ink cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop audit
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 lg:border-l lg:border-line lg:pl-8 flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">Sample filing packets</h2>
            <span className="text-sm text-ink-muted">One-click demo</span>
          </div>

          <div className="divide-y divide-line border-y border-line">
            {samples.length === 0 ? (
              <p className="py-4 text-sm text-ink-muted">Loading built-in filing packets...</p>
            ) : (
              samples.map((sample) => {
                const isThisRunning = isRunning && activeSampleId === sample.sample_id;
                const isAnomaly = sample.expected_profile === "anomalies";
                const shortLabel = isAnomaly
                  ? "Load ApexNova FY26 (Anomalies)"
                  : "Load Veritas FY26 (Clean)";

                return (
                  <div key={sample.sample_id} className="py-3.5 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink">{sample.company_name}</div>
                        <div className="text-sm text-ink-muted">
                          {isAnomaly
                            ? "5 planted verifiable red flags"
                            : "Clean control case, 5/5 reconciled"}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-sm font-semibold ${
                          isAnomaly ? "text-flag" : "text-pass"
                        }`}
                      >
                        {isAnomaly ? "Anomalies" : "Clean"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={isRunning || !sample.files_ready}
                        onClick={() => onRunSample(sample.sample_id)}
                        className="transition-surface inline-flex items-center gap-2 rounded-md border border-line-strong bg-canvas px-3 py-1.5 text-sm font-medium text-ink hover:border-ink hover:bg-parchment disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      >
                        {isThisRunning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        {shortLabel}
                      </button>

                      <div className="flex items-center gap-3 text-sm">
                        <a
                          href={sample.pdf_url}
                          download={sample.pdf_filename}
                          className="transition-surface inline-flex items-center gap-1 text-ink-muted hover:text-ink"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </a>
                        <a
                          href={sample.xlsx_url}
                          download={sample.xlsx_filename}
                          className="transition-surface inline-flex items-center gap-1 text-ink-muted hover:text-ink"
                        >
                          <Download className="h-3.5 w-3.5" />
                          XLSX
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
