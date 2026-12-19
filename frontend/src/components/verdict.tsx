/**
 * Shared verdict styling helpers and compact semantic status pill component.
 *
 * Maps `pass`, `watch`, and `red_flag` statuses to high-contrast institutional
 * fintech emerald, amber, and crimson color tokens meeting WCAG AA contrast.
 */

import { AlertTriangle, CheckCircle2, FileQuestion, XCircle } from "lucide-react";
import type { CheckStatus } from "../types/audit";

export const VERDICT_META: Record<
  CheckStatus,
  {
    label: string;
    pillClass: string;
    accentBarClass: string;
    textClass: string;
    subtleBgClass: string;
    borderClass: string;
  }
> = {
  pass: {
    label: "Pass",
    pillClass: "bg-pass-bg text-pass border-pass-border",
    accentBarClass: "bg-pass",
    textClass: "text-pass",
    subtleBgClass: "bg-pass-bg",
    borderClass: "border-pass-border",
  },
  watch: {
    label: "Watch",
    pillClass: "bg-watch-bg text-watch border-watch-border",
    accentBarClass: "bg-watch",
    textClass: "text-watch",
    subtleBgClass: "bg-watch-bg",
    borderClass: "border-watch-border",
  },
  red_flag: {
    label: "Red Flag",
    pillClass: "bg-flag-bg text-flag border-flag-border",
    accentBarClass: "bg-flag",
    textClass: "text-flag",
    subtleBgClass: "bg-flag-bg",
    borderClass: "border-flag-border",
  },
  needs_source: {
    label: "Needs source",
    pillClass: "bg-missing-bg text-missing border-missing-border",
    accentBarClass: "bg-missing",
    textClass: "text-missing",
    subtleBgClass: "bg-missing-bg",
    borderClass: "border-missing-border",
  },
};

export function formatPipelineLabel(mode: string, cached?: boolean): string {
  const base =
    mode === "deterministic_checks_hydrogen"
      ? "Deterministic Python (checks.py) → Gemini 4 Hydrogen"
      : "Gemini 4 Neon Planner + Python Sandbox (Custom Upload)";
  return cached ? `${base} · Cached` : base;
}

export function formatSessionBadge(interactionId: string): string {
  const alnum = interactionId.replace(/[^A-Za-z0-9]/g, "");
  const suffix = (alnum.slice(-4) || "0000").toUpperCase();
  return `Session #${suffix}`;
}

export function formatModelName(raw: string): string {
  const known: Record<string, string> = {
    "gemini-4-neon": "Gemini 4 Neon",
    "gemini-4-hydrogen": "Gemini 4 Hydrogen",
    "gemini-4-carbon": "Gemini 4 Carbon",
    "gemini-helium": "Gemini Helium",
  };
  return known[raw] ?? raw;
}

export function formatDuration(ms?: number | null): string {
  if (ms === null || ms === undefined) return "";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function formatClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function VerdictPill({ status, size = "sm" }: { status: CheckStatus; size?: "sm" | "md" }) {
  const meta = VERDICT_META[status];
  const Icon =
    status === "pass"
      ? CheckCircle2
      : status === "watch"
        ? AlertTriangle
        : status === "needs_source"
          ? FileQuestion
          : XCircle;
  const sizing = size === "md" ? "px-3 py-1 text-sm gap-1.5" : "px-2.5 py-0.5 text-xs gap-1.5";
  return (
    <span
      className={`inline-flex items-center rounded-md border font-semibold whitespace-nowrap ${meta.pillClass} ${sizing}`}
    >
      <Icon className={size === "md" ? "h-4 w-4 shrink-0" : "h-3.5 w-3.5 shrink-0"} />
      {meta.label}
    </span>
  );
}
