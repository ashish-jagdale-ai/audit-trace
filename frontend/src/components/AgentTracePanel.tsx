/**
 * Live observable agent trace panel fed by `/api/audit/stream` SSE events.
 *
 * Streams every ingestion, planning, sandboxed Python execution, and structured
 * synthesis step with exact clock timestamps, status icons, and step durations.
 * Automatically stays expanded while running and collapses cleanly after completion.
 */

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  XCircle,
} from "lucide-react";
import type { AuditTraceStep } from "../types/audit";
import { formatClock, formatDuration, formatPipelineLabel } from "./verdict";

interface AgentTracePanelProps {
  steps: AuditTraceStep[];
  isRunning: boolean;
  elapsedSeconds: number;
  executionMode?: string;
  cached?: boolean;
}

export function AgentTracePanel({
  steps,
  isRunning,
  elapsedSeconds,
  executionMode,
  cached,
}: AgentTracePanelProps) {
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const isExpanded = userExpanded !== null ? userExpanded : isRunning || steps.some((s) => s.status === "failed");

  if (steps.length === 0 && !isRunning) return null;

  const hasFailure = steps.some((s) => s.status === "failed");
  const completedCount = steps.filter((s) => s.status === "completed" || s.status === "warning").length;

  return (
    <section
      aria-label="Live observable agent trace"
      className="rounded-xl border border-line bg-surface"
    >
      <button
        type="button"
        onClick={() => setUserExpanded(!isExpanded)}
        className="transition-surface flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-parchment/40 cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          {isExpanded ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
          )}
          <h2 className="text-base font-semibold text-ink">Execution trace</h2>
          <span className="text-sm text-ink-muted truncate">
            {isRunning
              ? `${executionMode ? formatPipelineLabel(executionMode) : "Verification pipeline"} (${elapsedSeconds}s elapsed)`
              : hasFailure
                ? "Audit interrupted"
                : `${executionMode ? formatPipelineLabel(executionMode, cached) : `${completedCount} milestones verified`} · ${elapsedSeconds}s`}
          </span>
        </div>
        <div className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
          {steps.length} events
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-line divide-y divide-line">
          {steps.map((step) => {
            const Icon =
              step.status === "running"
                ? Loader2
                : step.status === "completed"
                  ? CheckCircle2
                  : step.status === "warning"
                    ? AlertTriangle
                    : XCircle;

            const iconColor =
              step.status === "running"
                ? "text-ink animate-spin"
                : step.status === "completed"
                  ? "text-pass"
                  : step.status === "warning"
                    ? "text-watch"
                    : "text-flag";

            return (
              <div
                key={`${step.step_id}-${step.timestamp}`}
                className="flex items-start gap-3.5 px-5 py-3"
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                    <span className="text-sm font-semibold text-ink">{step.label}</span>
                    <span className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                      {formatClock(step.timestamp)}
                      {step.duration_ms !== null && step.duration_ms !== undefined
                        ? ` · ${formatDuration(step.duration_ms)}`
                        : ""}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-ink-secondary">{step.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
