/**
 * Shared UI primitives following the AuditTrace AI Final Spec design tokens.
 *
 * Includes VerdictPill (always pairing color with verdict word), Chip, Avatar,
 * and PillButton components.
 */

import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { CheckStatus } from "../../types/audit";

export const VERDICT_STYLE: Record<
  CheckStatus,
  { label: string; color: string; bg: string; short: string }
> = {
  pass: { label: "Pass", color: "var(--pass)", bg: "var(--pass-bg)", short: "Pass" },
  watch: { label: "Watch", color: "var(--watch)", bg: "var(--watch-bg)", short: "Watch" },
  red_flag: { label: "Red Flag", color: "var(--red)", bg: "var(--red-bg)", short: "Red Flag" },
  needs_source: {
    label: "Needs source",
    color: "var(--needs)",
    bg: "var(--needs-bg)",
    short: "Needs source",
  },
};

export function VerdictPill({ status }: { status: CheckStatus }) {
  const s = VERDICT_STYLE[status];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "2px 9px",
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 600,
        lineHeight: 1.45,
        whiteSpace: "nowrap",
        color: s.color,
        border: `1px solid ${s.color}`,
        background: s.bg,
      }}
    >
      {s.label}
    </span>
  );
}

export function Chip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`at-chip ${className}`}>{children}</span>;
}

export function Avatar({
  initial,
  size = 32,
  bg = "var(--accent)",
}: {
  initial: string;
  size?: number;
  bg?: string;
}) {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: bg,
        color: "#ffffff",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: size <= 26 ? 11.5 : 13,
        fontWeight: 700,
        flexShrink: 0,
        lineHeight: 1,
      }}
    >
      {(initial || "A").charAt(0).toUpperCase()}
    </span>
  );
}

export function PillButton({
  variant = "blue",
  size = "md",
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "white" | "blue" | "outline" | "subtle";
  size?: "sm" | "md";
}) {
  const padding = size === "sm" ? "6px 12px" : "11px 22px";
  const fontSize = size === "sm" ? 12.5 : 13.5;

  const variantStyle =
    variant === "white"
      ? { background: "#ffffff", color: "#000000", border: "1px solid #ffffff" }
      : variant === "blue"
        ? { background: "var(--accent)", color: "#ffffff", border: "1px solid var(--accent)" }
        : variant === "outline"
          ? { background: "transparent", color: "#ffffff", border: "1px solid #555555" }
          : {
              background: "var(--surface-raised)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-strong)",
            };

  return (
    <button
      {...props}
      className={`at-pill-btn ${className}`}
      style={{ padding, fontSize, ...variantStyle, ...props.style }}
    >
      {children}
    </button>
  );
}
