/**
 * Compact single-line institutional header for AuditTrace AI.
 *
 * Displays the brand wordmark, live model pipeline architecture pulled from
 * `/api/health`, and the backend API key readiness indicator.
 */

import { Scale } from "lucide-react";
import type { HealthStatus } from "../types/audit";
import { formatModelName } from "./verdict";

interface HeaderProps {
  health: HealthStatus | null;
  healthError: string | null;
}

export function Header({ health, healthError }: HeaderProps) {
  const plannerLabel = health ? formatModelName(health.models.planner) : "Gemini 4 Neon";
  const formatterLabel = health ? formatModelName(health.models.formatter) : "Gemini 4 Hydrogen";

  const statusTone = healthError
    ? "text-flag"
    : health?.api_key_configured
      ? "text-pass"
      : "text-watch";

  const statusDot = healthError
    ? "bg-flag"
    : health?.api_key_configured
      ? "bg-pass"
      : "bg-watch";

  const statusText = healthError
    ? "API offline"
    : health === null
      ? "Connecting"
      : health.api_key_configured
        ? "API ready"
        : "Key missing";

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink text-white">
            <Scale className="h-4.5 w-4.5" strokeWidth={2} />
          </div>
          <div className="flex items-baseline gap-3 min-w-0">
            <span className="text-lg font-bold tracking-tight text-ink whitespace-nowrap">
              AuditTrace AI
            </span>
            <span className="hidden md:inline text-sm text-ink-muted truncate">
              {plannerLabel} · Python Sandbox · {formatterLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          <span
            className={`inline-flex items-center gap-2 text-sm font-medium whitespace-nowrap ${statusTone}`}
            title={healthError || (health?.api_key_configured ? "Backend and Gemini API key ready" : "Set GEMINI_API_KEY in .env")}
          >
            <span className={`h-2 w-2 rounded-full ${statusDot}`} />
            {statusText}
          </span>
        </div>
      </div>
    </header>
  );
}
