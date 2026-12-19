/**
 * Dual filing upload zones and verified sample packet launcher.
 *
 * Surfaces the 3 primary verified packets prominently (`Infosys 9M FY26`,
 * `Reliance H1 FY27`, `Sample (Planted ₹250 Cr Error)`) as first-class 1-click
 * demo buttons while keeping extra packets (`ApexNova FY26`, `Veritas FY26`)
 * cleanly accessible under a collapsible "More demo packets" toggle.
 */

import { useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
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
        className={`transition-surface group flex w-full items-center gap-3.5 rounded-lg border px-4 py-3 text-left ${
          isDragging
            ? "border-ink bg-parchment"
            : file
              ? "border-ink/40 bg-parchment/70"
              : "border-dashed border-line-strong bg-canvas hover:border-ink/60 hover:bg-parchment/50"
        } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
      >
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
            file
              ? "border-ink bg-ink text-white"
              : "border-line bg-surface text-ink-secondary group-hover:text-ink"
          }`}
        >
          {file ? <IconComponent className="h-4.5 w-4.5" /> : <Upload className="h-4 w-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-ink">
            {file ? file.name : title}
          </div>
          <div className="truncate text-xs text-ink-muted">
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

function SampleRow({
  sample,
  isRunning,
  activeSampleId,
  onRunSample,
}: {
  sample: SamplePacketInfo;
  isRunning: boolean;
  activeSampleId: string | null;
  onRunSample: (sampleId: string) => void;
}) {
  const isThisRunning = isRunning && activeSampleId === sample.sample_id;
  const profileTone =
    sample.expected_profile === "clean"
      ? "text-pass"
      : sample.expected_profile === "stress"
        ? "text-missing"
        : "text-flag";

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-line bg-canvas/70 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-bold text-ink leading-snug">{sample.title}</div>
          <div className="text-xs text-ink-muted mt-0.5">{sample.subtitle}</div>
        </div>
      </div>

      <div className={`font-mono text-xs font-semibold tabular-nums ${profileTone}`}>
        {sample.badge_summary}
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          disabled={isRunning || !sample.files_ready}
          onClick={() => onRunSample(sample.sample_id)}
          className="transition-surface inline-flex items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:border-ink hover:bg-parchment disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {isThisRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          Run packet
        </button>

        <div className="flex items-center gap-2.5 text-xs">
          <a
            href={sample.pdf_url}
            download={sample.pdf_filename}
            className="transition-surface inline-flex items-center gap-1 text-ink-muted hover:text-ink"
          >
            <Download className="h-3 w-3" />
            PDF
          </a>
          <a
            href={sample.xlsx_url}
            download={sample.xlsx_filename}
            className="transition-surface inline-flex items-center gap-1 text-ink-muted hover:text-ink"
          >
            <Download className="h-3 w-3" />
            XLSX
          </a>
        </div>
      </div>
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
  const [showSecondary, setShowSecondary] = useState(false);
  const canRunUpload = Boolean(pdfFile && xlsxFile && !isRunning);

  const primarySamples = samples.filter((s) => s.tier === "primary");
  const secondarySamples = samples.filter((s) => s.tier !== "primary");

  return (
    <section
      aria-label="Verified demo packets and custom filing upload"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Verify corporate filings with deterministic Python
            </h1>
            <p className="mt-1 text-sm text-ink-secondary max-w-[70ch]">
              Run a verified filing packet instantly (deterministic checks.py plus Gemini 4 Hydrogen narrative) or upload any custom PDF report and Excel workbook for full Gemini 4 Neon sandboxed verification.
            </p>
          </div>
        </div>

        {samples.length === 0 ? (
          <p className="py-3 text-sm text-ink-muted">Loading verified filing packets...</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-3 pt-1">
            {primarySamples.map((sample) => (
              <SampleRow
                key={sample.sample_id}
                sample={sample}
                isRunning={isRunning}
                activeSampleId={activeSampleId}
                onRunSample={onRunSample}
              />
            ))}
          </div>
        )}

        {secondarySamples.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowSecondary((v) => !v)}
              className="transition-surface inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              {showSecondary ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
              More demo packets ({secondarySamples.length})
            </button>

            {showSecondary && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {secondarySamples.map((sample) => (
                  <SampleRow
                    key={sample.sample_id}
                    sample={sample}
                    isRunning={isRunning}
                    activeSampleId={activeSampleId}
                    onRunSample={onRunSample}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-line pt-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Custom filing upload</h2>
          <span className="text-xs text-ink-muted">
            Full Gemini 4 Neon planner + sandboxed Python execution
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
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
          </div>
          <div className="lg:col-span-5">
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
          <div className="lg:col-span-2 flex items-center gap-2">
            <button
              type="button"
              disabled={!canRunUpload}
              onClick={onRunUpload}
              className="transition-surface inline-flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              {isRunning && !activeSampleId ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              Run audit
            </button>
          </div>
        </div>

        {isRunning && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onCancel}
              className="transition-surface inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink-secondary hover:bg-parchment hover:text-ink cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop audit
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
