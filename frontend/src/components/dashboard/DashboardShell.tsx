/**
 * Dashboard shell matching Final Spec §1.3, §1.4, and §3.3.
 *
 * Includes the top demo bar (Customize link, Role lens dropdown, Avatar menu
 * with Profile / Notifications / Security / Reset / Log out), responsive left
 * sidebar (`<Company>` + `Pro` chip, 6 view items, PACKETS quick-switcher), and
 * Esc / outside-click dismissal across all menus.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSearch,
  History,
  Home,
  LogOut,
  MessageSquare,
  Package,
  Plus,
  Shield,
  Sliders,
  Upload,
  User,
} from "lucide-react";
import type {
  AppRoute,
  AuthMode,
  DashboardView,
  HistoryRun,
  RoleLens,
  SamplePacketInfo,
  UserProfile,
} from "../../types/audit";
import { PACKET_SHORT_LABELS, formatShortDate } from "../../lib/audit";
import { getDisplayFullName } from "../../lib/storage";
import { Avatar, Chip, VERDICT_STYLE } from "../ui/primitives";

interface DashboardShellProps {
  authMode: AuthMode;
  profile: UserProfile;
  role: RoleLens;
  activeView: DashboardView;
  samples: SamplePacketInfo[];
  activePacketId: string | null;
  activeReportId: string | null;
  isRunning: boolean;
  history: HistoryRun[];
  passCount: number;
  onChangeRole: (role: RoleLens) => void;
  onSelectView: (view: DashboardView) => void;
  onSelectPacket: (sampleId: string) => void;
  onOpenUpload: () => void;
  onOpenHistoryRun: (run: HistoryRun) => void;
  onNavigate: (route: AppRoute) => void;
  onResetDemo: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const ROLE_OPTIONS: { id: RoleLens; label: string; desc: string }[] = [
  { id: "auditor", label: "Auditor", desc: "Full view: checks, proof code, history, export" },
  { id: "investor", label: "Investor", desc: "Verdict-first: proof collapsed behind toggle" },
  { id: "analyst", label: "Analyst", desc: "Evidence-first: grid open & chart labels on" },
  { id: "reviewer", label: "Reviewer", desc: "Read-only: run & upload disabled" },
];

export function DashboardShell({
  authMode,
  profile,
  role,
  activeView,
  samples,
  activePacketId,
  activeReportId,
  isRunning,
  history,
  passCount,
  onChangeRole,
  onSelectView,
  onSelectPacket,
  onOpenUpload,
  onOpenHistoryRun,
  onNavigate,
  onResetDemo,
  onLogout,
  children,
}: DashboardShellProps) {
  const isAccount = authMode === "account";
  const [roleOpen, setRoleOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [subPanel, setSubPanel] = useState<"none" | "profile" | "notifications" | "security">("none");
  const [sampleLibOpen, setSampleLibOpen] = useState(false);

  const uploadedRuns = history.filter((r) => r.source === "upload");

  const roleRef = useRef<HTMLDivElement | null>(null);
  const avatarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setRoleOpen(false);
        setAvatarOpen(false);
        setSubPanel("none");
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (roleRef.current && !roleRef.current.contains(target)) {
        setRoleOpen(false);
      }
      if (avatarRef.current && !avatarRef.current.contains(target)) {
        setAvatarOpen(false);
        setSubPanel("none");
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  const fullName = getDisplayFullName(profile);
  const activeRoleMeta = ROLE_OPTIONS.find((r) => r.id === role) ?? ROLE_OPTIONS[0];

  const navItems: { id: DashboardView; label: string; icon: typeof Home; badge?: string }[] = [
    { id: "home", label: "Home", icon: Home },
    { id: "history", label: "History", icon: History, badge: String(history.length) },
    { id: "checks", label: "Checks", icon: CheckCircle2, badge: `${passCount}/5` },
    { id: "packets", label: "Packets", icon: Package },
    { id: "proof", label: "Proof", icon: FileSearch },
    { id: "followup", label: "Follow-up", icon: MessageSquare },
  ];

  const notifications = history.slice(0, 5).map((run) => ({
    id: run.id,
    title:
      run.worstVerdict === "red_flag"
        ? `Red Flag detected — ${run.filingName}`
        : `Verification complete — ${run.filingName}`,
    date: formatShortDate(run.timestamp),
    verdict: run.worstVerdict,
    run,
  }));

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-app)", color: "var(--text-primary)", display: "flex", flexDirection: "column" }}>
      {/* Top Demo Bar */}
      <div
        style={{
          background: "var(--bg-app)",
          borderBottom: "1px solid var(--hairline)",
          padding: "10px 14px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          position: "relative",
          zIndex: 30,
        }}
      >
        {isAccount ? (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 12.5 }}>
            <span style={{ color: "#ffffff", fontWeight: 600 }}>{profile.company}</span>
            <span style={{ color: "var(--text-faint)" }}>·</span>
            <span style={{ color: "var(--text-muted)" }}>{profile.industry}</span>
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 12.5 }}>
            <span style={{ color: "var(--text-secondary)" }}>Explore the AuditTrace Demo.</span>
            <button
              type="button"
              onClick={() => onNavigate("/customize")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--accent-link)",
                textDecoration: "underline",
                cursor: "pointer",
                fontSize: 12.5,
                padding: 0,
              }}
            >
              Customize your experience
            </button>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Role selector */}
          <div ref={roleRef} style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => {
                setRoleOpen((v) => !v);
                setAvatarOpen(false);
                setSubPanel("none");
              }}
              className="at-transition"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "var(--surface-raised)",
                border: "1px solid var(--border-strong)",
                borderRadius: 999,
                padding: "5px 11px",
                fontSize: 12,
                color: "var(--text-secondary)",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <span>Viewing as</span>
              <strong style={{ color: "#ffffff", fontWeight: 600 }}>{activeRoleMeta.label}</strong>
              <ChevronDown size={13} />
            </button>

            {roleOpen && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 8px)",
                  right: 0,
                  width: 245,
                  background: "var(--surface)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: 12,
                  padding: 6,
                  boxShadow: "0 16px 40px rgba(0,0,0,0.55)",
                  zIndex: 50,
                }}
              >
                {ROLE_OPTIONS.map((opt) => {
                  const active = opt.id === role;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onChangeRole(opt.id);
                        setRoleOpen(false);
                      }}
                      className="at-transition"
                      style={{
                        width: "100%",
                        textAlign: "left",
                        border: "none",
                        borderRadius: 8,
                        padding: "8px 10px",
                        background: active ? "var(--surface-selected)" : "transparent",
                        cursor: "pointer",
                        display: "block",
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 650, color: active ? "#ffffff" : "var(--text-secondary)" }}>
                        {opt.label}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Avatar dropdown */}
          <div ref={avatarRef} style={{ position: "relative" }}>
            <button
              type="button"
              aria-label="Open profile menu"
              onClick={() => {
                setAvatarOpen((v) => !v);
                setSubPanel("none");
                setRoleOpen(false);
              }}
              style={{
                background: "transparent",
                border: "none",
                padding: 0,
                cursor: "pointer",
                display: "inline-flex",
              }}
            >
              <Avatar initial={profile.firstName} size={32} />
            </button>

            {avatarOpen && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 8px)",
                  right: 0,
                  width: 260,
                  background: "var(--surface)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: 12,
                  padding: 8,
                  boxShadow: "0 16px 40px rgba(0,0,0,0.6)",
                  zIndex: 50,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 8px 10px" }}>
                  <Avatar initial={profile.firstName} size={32} />
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 650,
                        color: "#ffffff",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {fullName}
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: "var(--text-muted)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {profile.email}
                    </div>
                  </div>
                </div>

                <div style={{ borderTop: "1px solid var(--hairline)", margin: "4px 0" }} />

                {subPanel === "none" && (
                  <>
                    {[
                      { label: "Profile", icon: User, action: () => setSubPanel("profile") },
                      { label: "Notifications", icon: Bell, action: () => setSubPanel("notifications") },
                      { label: "Security", icon: Shield, action: () => setSubPanel("security") },
                      {
                        label: isAccount ? "Edit profile" : "Customize demo",
                        icon: Sliders,
                        action: () => {
                          setAvatarOpen(false);
                          onNavigate("/customize");
                        },
                      },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={item.action}
                          className="at-transition"
                          style={{
                            width: "100%",
                            display: "flex",
                            alignItems: "center",
                            gap: 9,
                            padding: "8px 9px",
                            borderRadius: 8,
                            border: "none",
                            background: "transparent",
                            color: "var(--text-secondary)",
                            fontSize: 13,
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-raised)")}
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                        >
                          <Icon size={14} />
                          {item.label}
                        </button>
                      );
                    })}

                    <div style={{ borderTop: "1px solid var(--hairline)", margin: "4px 0" }} />

                    <button
                      type="button"
                      onClick={() => {
                        setAvatarOpen(false);
                        onLogout();
                      }}
                      className="at-transition"
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        padding: "8px 9px",
                        borderRadius: 8,
                        border: "none",
                        background: "transparent",
                        color: "var(--red)",
                        fontSize: 13,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-raised)")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <LogOut size={14} />
                      Log out
                    </button>
                  </>
                )}

                {subPanel === "profile" && (
                  <div style={{ padding: "8px 9px", display: "flex", flexDirection: "column", gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setSubPanel("none")}
                      style={{ background: "transparent", border: "none", color: "var(--accent-link)", fontSize: 11.5, textAlign: "left", cursor: "pointer", padding: 0 }}
                    >
                      ← Back
                    </button>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.55 }}>
                      <div><span style={{ color: "var(--text-muted)" }}>Name:</span> {fullName}</div>
                      <div><span style={{ color: "var(--text-muted)" }}>Company:</span> {profile.company}</div>
                      <div><span style={{ color: "var(--text-muted)" }}>Industry:</span> {profile.industry}</div>
                      <div><span style={{ color: "var(--text-muted)" }}>Email:</span> {profile.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarOpen(false);
                        onNavigate("/customize");
                      }}
                      style={{ background: "transparent", border: "none", color: "var(--accent-link)", fontSize: 12, textAlign: "left", cursor: "pointer", padding: 0, textDecoration: "underline" }}
                    >
                      {isAccount ? "Edit profile" : "Edit in Customize"}
                    </button>
                  </div>
                )}

                {subPanel === "notifications" && (
                  <div style={{ padding: "8px 6px", display: "flex", flexDirection: "column", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setSubPanel("none")}
                      style={{ background: "transparent", border: "none", color: "var(--accent-link)", fontSize: 11.5, textAlign: "left", cursor: "pointer", padding: "0 3px" }}
                    >
                      ← Back
                    </button>
                    {notifications.length === 0 ? (
                      <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "6px 3px" }}>
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onOpenHistoryRun(n.run);
                            setAvatarOpen(false);
                            setSubPanel("none");
                          }}
                          style={{
                            width: "100%",
                            textAlign: "left",
                            border: "none",
                            background: "var(--surface-raised)",
                            borderRadius: 8,
                            padding: "7px 8px",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ fontSize: 12, color: VERDICT_STYLE[n.verdict].color, fontWeight: 600 }}>
                            {n.title}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>{n.date}</div>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {subPanel === "security" && (
                  <div style={{ padding: "8px 9px", display: "flex", flexDirection: "column", gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => setSubPanel("none")}
                      style={{ background: "transparent", border: "none", color: "var(--accent-link)", fontSize: 11.5, textAlign: "left", cursor: "pointer", padding: 0 }}
                    >
                      ← Back
                    </button>
                    <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                      {isAccount
                        ? "Passwords are hashed locally with SHA-256 via Web Crypto API. Your history and follow-ups stay isolated to this account in your browser."
                        : "Demo mode: no password is stored or sent. Preferences and run history live only in your browser's local storage."}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarOpen(false);
                        setSubPanel("none");
                        onResetDemo();
                      }}
                      style={{
                        border: "1px solid var(--red)",
                        background: "var(--red-bg)",
                        color: "var(--red)",
                        borderRadius: 8,
                        padding: "7px 10px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {isAccount ? "Clear workspace history" : "Reset demo data"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main layout: sidebar + content */}
      <div className="flex flex-1 flex-col md:flex-row">
        <aside
          className="w-full md:w-[210px] md:min-w-[195px] md:max-w-[220px] shrink-0 border-b md:border-b-0 md:border-r"
          style={{
            borderColor: "var(--hairline)",
            padding: "16px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          {/* Workspace header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "0 4px" }}>
            <span
              style={{
                fontSize: 14.5,
                fontWeight: 700,
                color: "#ffffff",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {profile.company}
            </span>
            <Chip>Pro</Chip>
          </div>

          {/* Primary nav */}
          <nav className="grid grid-cols-3 gap-1 md:flex md:flex-col md:gap-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className="at-transition"
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 9px",
                    borderRadius: 8,
                    border: "none",
                    background: isActive ? "#1c1f2a" : "transparent",
                    color: isActive ? "#ffffff" : "var(--text-secondary)",
                    fontSize: 13,
                    fontWeight: isActive ? 600 : 500,
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) e.currentTarget.style.background = "var(--surface-raised)";
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) e.currentTarget.style.background = "transparent";
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <Icon size={15} style={{ flexShrink: 0, color: isActive ? "#ffffff" : "var(--text-muted)" }} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className="font-mono tabular-nums hidden md:inline"
                      style={{ fontSize: 11, color: "var(--text-muted)" }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* PACKETS quick-switcher */}
          {isAccount ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                    padding: "0 6px",
                  }}
                >
                  MY PACKETS
                </div>

                <div className="flex flex-wrap gap-1.5 md:flex-col md:gap-1.5">
                  {uploadedRuns.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: "var(--text-faint)", padding: "2px 6px" }}>
                      No uploaded filings yet
                    </div>
                  ) : (
                    uploadedRuns.map((run) => {
                      const active = activeReportId !== null && run.report?.audit_id === activeReportId;
                      return (
                        <button
                          key={run.id}
                          type="button"
                          disabled={isRunning}
                          onClick={() => onOpenHistoryRun(run)}
                          className="at-pill-btn md:w-full md:justify-start"
                          style={{
                            padding: "7px 11px",
                            fontSize: 12,
                            fontWeight: active ? 600 : 500,
                            textAlign: "left",
                            background: active ? "var(--accent)" : "var(--surface-raised)",
                            border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
                            color: active ? "#ffffff" : "var(--text-secondary)",
                          }}
                        >
                          <span className="truncate">{run.filingName}</span>
                        </button>
                      );
                    })
                  )}

                  <button
                    type="button"
                    disabled={role === "reviewer" || isRunning}
                    title={role === "reviewer" ? "Reviewer role is read-only" : "Upload paired PDF and XLSX"}
                    onClick={onOpenUpload}
                    className="at-pill-btn md:w-full md:justify-start"
                    style={{
                      padding: "7px 11px",
                      fontSize: 12,
                      fontWeight: 500,
                      background: "transparent",
                      border: "1px dashed var(--border-strong)",
                      color: "var(--text-muted)",
                    }}
                  >
                    <Plus size={13} />
                    New packet
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setSampleLibOpen((v) => !v)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: "100%",
                    background: "transparent",
                    border: "none",
                    padding: "4px 6px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "var(--text-muted)",
                    cursor: "pointer",
                  }}
                >
                  <span>Sample Library ({samples.length})</span>
                  {sampleLibOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>

                {sampleLibOpen && (
                  <div className="flex flex-wrap gap-1.5 md:flex-col md:gap-1.5">
                    {samples.map((pkt) => {
                      const active = activePacketId === pkt.sample_id;
                      const label = PACKET_SHORT_LABELS[pkt.sample_id] || pkt.title;
                      return (
                        <button
                          key={pkt.sample_id}
                          type="button"
                          disabled={isRunning}
                          onClick={() => onSelectPacket(pkt.sample_id)}
                          className="at-pill-btn md:w-full md:justify-start"
                          style={{
                            padding: "6px 10px",
                            fontSize: 11.5,
                            fontWeight: active ? 600 : 500,
                            textAlign: "left",
                            background: active ? "var(--accent)" : "var(--surface-raised)",
                            border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
                            color: active ? "#ffffff" : "var(--text-secondary)",
                          }}
                        >
                          <span className="truncate">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  letterSpacing: "0.06em",
                  color: "var(--text-muted)",
                  textTransform: "uppercase",
                  padding: "0 6px",
                }}
              >
                PACKETS
              </div>

              <div className="flex flex-wrap gap-1.5 md:flex-col md:gap-1.5">
                {samples.map((pkt) => {
                  const active = activePacketId === pkt.sample_id;
                  const label = PACKET_SHORT_LABELS[pkt.sample_id] || pkt.title;
                  return (
                    <button
                      key={pkt.sample_id}
                      type="button"
                      disabled={isRunning}
                      onClick={() => onSelectPacket(pkt.sample_id)}
                      className="at-pill-btn md:w-full md:justify-start"
                      style={{
                        padding: "7px 11px",
                        fontSize: 12,
                        fontWeight: active ? 600 : 500,
                        textAlign: "left",
                        background: active ? "var(--accent)" : "var(--surface-raised)",
                        border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
                        color: active ? "#ffffff" : "var(--text-secondary)",
                      }}
                    >
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={role === "reviewer" || isRunning}
                  title={role === "reviewer" ? "Reviewer role is read-only" : "Upload paired PDF and XLSX"}
                  onClick={onOpenUpload}
                  className="at-pill-btn md:w-full md:justify-start"
                  style={{
                    padding: "7px 11px",
                    fontSize: 12,
                    fontWeight: 500,
                    background: "transparent",
                    border: "1px dashed var(--border-strong)",
                    color: "var(--text-muted)",
                  }}
                >
                  <Upload size={13} />
                  New packet
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Main view container */}
        <main
          style={{
            flex: "1 1 0%",
            minWidth: 0,
            padding: "18px 18px 40px",
          }}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
