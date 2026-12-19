/**
 * Live observable forensic telemetry console fed by `/api/audit/stream` SSE events.
 *
 * Shows the active execution path pill, live elapsed timer, 4-stage milestone
 * stepper (`Intake` → `Cell & Page Indexing` → `Python Verification` →
 * `Scorecard Synthesis`), and collapsible timestamped event log.
 */

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Terminal,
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

const MILESTONES = [
  { key: "intake", label: "Intake" },
  { key: "indexing", label: "Cell & Page Indexing" },
  { key: "verification", label: "Python Verification" },
  { key: "synthesis", label: "Scorecard Synthesis" },
];

function computeActiveMilestone(steps: AuditTraceStep[], isRunning: boolean): number {
  if (steps.some((s) => s.step_id === "cache_hit")) return 4;
  if (steps.some((s) => s.stage === "synthesis" && s.status === "completed")) return 4;
  if (steps.some((s) => s.stage === "synthesis")) return 3;
  if (steps.some((s) => s.stage === "verification" || s.stage === "planning")) return 2;
  if (steps.some((s) => s.stage === "ingestion")) return 1;
  return isRunning ? 0 : -1;
}

export function AgentTracePanel({
  steps,
  isRunning,
  elapsedSeconds,
  executionMode,
  cached,
}: AgentTracePanelProps) {
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const hasFailure = steps.some((s) => s.status === "failed");
  const isExpanded = userExpanded !== null ? userExpanded : isRunning || hasFailure;

  if (steps.length === 0 && !isRunning) return null;

  const activeMilestone = computeActiveMilestone(steps, isRunning);
  const totalStepMs = steps.reduce((acc, s) => acc + (s.duration_ms ?? 0), 0);
  const elapsedLabel = cached
    ? "0.01s cached"
    : isRunning
      ? `${elapsedSeconds.toFixed(1)}s`
      : totalStepMs > 0
        ? `${(totalStepMs / 1000).toFixed(1)}s`
        : `${elapsedSeconds}s`;

  return (
    <section
      aria-label="Live forensic telemetry console"
      className="rounded-xl border border-line bg-surface overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setUserExpanded(!isExpanded)}
        className="transition-surface flex w-full flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-parchment/40 cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {isExpanded ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
          )}
          <Terminal className="h-4 w-4 shrink-0 text-cyan-accent" />
          <h2 className="text-sm font-bold text-ink">Execution Console</h2>
          <span className="rounded border border-cyan-border bg-cyan-bg px-2 py-0.5 font-mono text-[11px] font-medium text-cyan-accent">
            {formatPipelineLabel(executionMode ?? "gemini_neon_planner", cached)}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0 font-mono text-xs tabular-nums">
          <span className={isRunning ? "text-cyan-accent font-semibold" : "text-ink-muted"}>
            {elapsedLabel}
          </span>
          <span className="text-ink-muted">{steps.length} events</span>
        </div>
      </button>

      {/* 4-Stage Milestone Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-line bg-canvas/50 divide-y sm:divide-y-0 sm:divide-x divide-line">
        {MILESTONES.map((m, idx) => {
          const done = !hasFailure && (activeMilestone > idx || activeMilestone === 4);
          const current = isRunning && activeMilestone === idx;
          return (
            <div key={m.key} className="flex items-center gap-2 px-4 py-2.5">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  done
                    ? "bg-pass"
                    : current
                      ? "bg-cyan-accent animate-pulse"
                      : "bg-line-strong"
                }`}
              />
              <span
                className={`text-xs font-medium truncate ${
                  done ? "text-ink" : current ? "text-cyan-accent" : "text-ink-muted"
                }`}
              >
                {m.label}
              </span>
            </div>
          );
        })}
      </div>

      {isExpanded && (
        <div className="border-t border-line bg-[#060A12] divide-y divide-slate-800/80 font-mono text-xs">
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
                ? "text-sky-400 animate-spin"
                : step.status === "completed"
                  ? "text-emerald-400"
                  : step.status === "warning"
                    ? "text-amber-400"
                    : "text-red-400";

            return (
              <div
                key={`${step.step_id}-${step.timestamp}`}
                className="flex items-start gap-3 px-5 py-2.5"
              >
                <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconColor}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                    <span className="font-semibold text-slate-100">{step.label}</span>
                    <span className="text-slate-400 tabular-nums whitespace-nowrap">
                      {formatClock(step.timestamp)}
                      {step.duration_ms !== null && step.duration_ms !== undefined
                        ? ` · ${formatDuration(step.duration_ms)}`
                        : ""}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-400 whitespace-pre-wrap break-words">
                    {step.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
