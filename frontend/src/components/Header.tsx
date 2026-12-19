/**
 * Institutional command header for AuditTrace AI.
 *
 * Features a custom Shield/Ledger vector mark, live Gemini 4 architecture pills,
 * Dark/Light theme toggle persisted in localStorage, and live API readiness pill.
 */

import { Moon, Sun } from "lucide-react";
import type { HealthStatus } from "../types/audit";
import { formatModelName } from "./verdict";

interface HeaderProps {
  health: HealthStatus | null;
  healthError: string | null;
  theme: "dark" | "light";
  onToggleTheme: () => void;
}

function AuditTraceLogo() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M12 2.5L4 6v5.5c0 5.05 3.4 9.74 8 11 4.6-1.26 8-5.95 8-11V6l-8-3.5z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 9.5h7M8.5 13h4.5M14.5 13.5l1.5 1.5 3-3.5"
        stroke="var(--at-cyan)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Header({ health, healthError, theme, onToggleTheme }: HeaderProps) {
  const plannerLabel = health ? formatModelName(health.models.planner) : "Gemini 4 Neon";
  const formatterLabel = health ? formatModelName(health.models.formatter) : "Gemini 4 Hydrogen";

  const statusClasses = healthError
    ? "border-flag-border bg-flag-bg text-flag"
    : health?.api_key_configured
      ? "border-pass-border bg-pass-bg text-pass"
      : "border-watch-border bg-watch-bg text-watch";

  const statusDot = healthError
    ? "bg-flag"
    : health?.api_key_configured
      ? "bg-pass"
      : "bg-watch";

  const statusText = healthError
    ? "API Offline"
    : health === null
      ? "Connecting"
      : health.api_key_configured
        ? "API Ready"
        : "Key Missing";

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink">
            <AuditTraceLogo />
          </div>
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-lg font-bold tracking-tight text-ink whitespace-nowrap">
              AuditTrace AI
            </span>
            <div className="hidden lg:flex items-center gap-1.5 text-xs font-mono text-ink-muted">
              <span className="rounded border border-line bg-surface px-2 py-0.5 text-ink-secondary">
                {plannerLabel}
              </span>
              <span>·</span>
              <span className="rounded border border-cyan-border bg-cyan-bg px-2 py-0.5 text-cyan-accent">
                Python Sandbox
              </span>
              <span>·</span>
              <span className="rounded border border-line bg-surface px-2 py-0.5 text-ink-secondary">
                {formatterLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to Light Archival Mode" : "Switch to Dark Forensic Terminal"}
            className="transition-surface inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-medium text-ink-secondary hover:border-cyan-border hover:text-ink cursor-pointer"
          >
            {theme === "dark" ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          <span
            className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap ${statusClasses}`}
            title={
              healthError ||
              (health?.api_key_configured
                ? "FastAPI backend and Gemini API key active"
                : "Add GEMINI_API_KEY in .env")
            }
          >
            <span className={`h-2 w-2 rounded-full ${statusDot}`} />
            {statusText}
          </span>
        </div>
      </div>
    </header>
  );
}
