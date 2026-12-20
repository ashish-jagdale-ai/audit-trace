/**
 * AuditTrace AI root application controller.
 *
 * Coordinates zero-dependency History API routing (`/`, `/signin?mode=login|signup`,
 * `/customize`, `/dashboard`), client-side account auth & strict route guards,
 * isolated per-user storage vs. 1-click demo mode, live SSE trace streaming,
 * structured follow-up recalculation, and the Proof Drawer.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Download, Play, Upload } from "lucide-react";
import { checkConnectivity, fetchSamples, sendFollowUp, streamAudit } from "./api/client";
import { CustomizePage } from "./components/CustomizePage";
import { LandingPage } from "./components/LandingPage";
import { SignInPage } from "./components/SignInPage";
import { ChecksPanel } from "./components/dashboard/ChecksPanel";
import { ChecksView } from "./components/dashboard/ChecksView";
import { DashboardShell } from "./components/dashboard/DashboardShell";
import { FollowUpView } from "./components/dashboard/FollowUpView";
import { HistoryView } from "./components/dashboard/HistoryView";
import { IntegrityCard } from "./components/dashboard/IntegrityCard";
import { PacketsView } from "./components/dashboard/PacketsView";
import { PerformanceDetail } from "./components/dashboard/PerformanceDetail";
import { ProofDrawer } from "./components/dashboard/ProofDrawer";
import { ProofView } from "./components/dashboard/ProofView";
import { TraceConsole } from "./components/dashboard/TraceConsole";
import { UploadModal } from "./components/dashboard/UploadModal";
import { PillButton } from "./components/ui/primitives";
import {
  GENERIC_AUDIT_ERROR,
  GENERIC_FOLLOWUP_ERROR,
  PACKET_SHORT_LABELS,
  computeIntegrityScore,
  exportAuditReport,
  getWorstVerdict,
  sortChecksExceptionFirst,
  sortPackets,
} from "./lib/audit";
import {
  findUserByEmail,
  loadAuthSession,
  saveAuthSession,
  updateRegisteredUser,
  userRecordToProfile,
} from "./lib/auth";
import { navigateTo, readCurrentRoute, readSignInMode } from "./lib/router";
import {
  DEFAULT_PROFILE,
  clearUserWorkspaceData,
  loadActivePacketId,
  loadFollowUps,
  loadHistory,
  loadProfile,
  loadRole,
  resetAllDemoData,
  saveActivePacketId,
  saveFollowUps,
  saveHistory,
  saveProfile,
  saveRole,
} from "./lib/storage";
import type {
  AppRoute,
  AuditReport,
  AuditTraceStep,
  AuthSession,
  DashboardView,
  FollowUpEntry,
  ForensicCheckCard,
  HistoryRun,
  RoleLens,
  SamplePacketInfo,
  SignInMode,
  StoredUserRecord,
  UserProfile,
} from "./types/audit";

function resolveInitialProfile(session: AuthSession | null): UserProfile {
  if (session?.authMode === "account" && session.activeUserEmail) {
    const user = findUserByEmail(session.activeUserEmail);
    if (user) return userRecordToProfile(user);
  }
  return loadProfile();
}

export function App() {
  const initialSession = useMemo(() => loadAuthSession(), []);
  const initialUserEmail =
    initialSession?.authMode === "account" ? initialSession.activeUserEmail : null;

  const [route, setRoute] = useState<AppRoute>(() => readCurrentRoute());
  const [signInMode, setSignInMode] = useState<SignInMode>(() => readSignInMode());
  const [session, setSession] = useState<AuthSession | null>(initialSession);
  const [activeView, setActiveView] = useState<DashboardView>("home");

  const [profile, setProfile] = useState<UserProfile>(() => resolveInitialProfile(initialSession));
  const [role, setRole] = useState<RoleLens>(() => loadRole(initialUserEmail));
  const [history, setHistory] = useState<HistoryRun[]>(() => loadHistory(initialUserEmail));
  const [followUps, setFollowUps] = useState<FollowUpEntry[]>(() => loadFollowUps(initialUserEmail));
  const [activePacketId, setActivePacketId] = useState<string | null>(() =>
    initialSession?.authMode === "demo"
      ? loadActivePacketId(loadProfile().defaultPacketId)
      : null,
  );

  const [samples, setSamples] = useState<SamplePacketInfo[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(true);
  const [serviceError, setServiceError] = useState<string | null>(null);

  const [report, setReport] = useState<AuditReport | null>(null);
  const [selectedCheckId, setSelectedCheckId] = useState<string | null>(null);
  const [traceSteps, setTraceSteps] = useState<AuditTraceStep[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [currentInteractionId, setCurrentInteractionId] = useState<string | null>(null);

  const [checksHighlighted, setChecksHighlighted] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerFocusCoord, setDrawerFocusCoord] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [xlsxFile, setXlsxFile] = useState<File | null>(null);

  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);
  const autoRunTriggeredRef = useRef(false);

  const scopedUserEmail = session?.authMode === "account" ? session.activeUserEmail : null;
  const authMode = session?.authMode ?? "demo";

  const handleNavigate = useCallback((next: AppRoute, query?: string) => {
    navigateTo(next, { query });
    setRoute(next);
    if (next === "/signin") {
      setSignInMode(readSignInMode());
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(readCurrentRoute());
      setSignInMode(readSignInMode());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Route guard: redirect unauthenticated visits to /dashboard or /customize to /signin?mode=login
  useEffect(() => {
    if ((route === "/dashboard" || route === "/customize") && !session) {
      navigateTo("/signin", { replace: true, query: "mode=login" });
      setRoute("/signin");
      setSignInMode("login");
    }
  }, [route, session]);

  const hydrateWorkspace = useCallback((nextSession: AuthSession) => {
    streamAbortRef.current?.abort();
    setIsRunning(false);
    setAuditError(null);
    setFollowUpError(null);
    setDrawerOpen(false);
    setDrawerFocusCoord(null);
    setUploadOpen(false);
    setPdfFile(null);
    setXlsxFile(null);
    setReport(null);
    setSelectedCheckId(null);
    setTraceSteps([]);
    setCurrentInteractionId(null);
    setActiveView("home");

    if (nextSession.authMode === "account" && nextSession.activeUserEmail) {
      const user = findUserByEmail(nextSession.activeUserEmail);
      const email = nextSession.activeUserEmail;
      setProfile(
        user
          ? userRecordToProfile(user)
          : {
              firstName: "",
              lastName: "",
              email,
              company: "",
              industry: "Fintech",
              defaultPacketId: "",
            },
      );
      setRole(loadRole(email));
      setHistory(loadHistory(email));
      setFollowUps(loadFollowUps(email));
      setActivePacketId(null);
      // Do not auto-run demo packets for registered accounts
      autoRunTriggeredRef.current = true;
      return;
    }

    const demoProfile = loadProfile();
    setProfile(demoProfile);
    setRole(loadRole(null));
    setHistory(loadHistory(null));
    setFollowUps(loadFollowUps(null));
    setActivePacketId(loadActivePacketId(demoProfile.defaultPacketId));
    autoRunTriggeredRef.current = false;
  }, []);

  const loadSampleCatalog = useCallback(async () => {
    setSamplesLoading(true);
    setServiceError(null);
    try {
      await checkConnectivity();
      const raw = await fetchSamples();
      setSamples(sortPackets(raw));
      setServiceError(null);
    } catch {
      setServiceError("Couldn't reach the audit service — retry");
    } finally {
      setSamplesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSampleCatalog();
  }, [loadSampleCatalog]);

  const recordHistoryRun = useCallback(
    (completed: AuditReport, source: "sample" | "upload") => {
      const score = computeIntegrityScore(completed);
      const filingName =
        (completed.sample_id && PACKET_SHORT_LABELS[completed.sample_id]) ||
        completed.company_name ||
        completed.source_pdf_name;
      const entry: HistoryRun = {
        id: `${completed.audit_id}-${Date.now()}`,
        timestamp: completed.generated_at || new Date().toISOString(),
        packetId: completed.sample_id ?? null,
        filingName,
        score,
        passCount: completed.executive_summary.pass_count,
        watchCount: completed.executive_summary.watch_count,
        redFlagCount: completed.executive_summary.red_flag_count,
        needsSourceCount: completed.executive_summary.needs_source_count ?? 0,
        worstVerdict: getWorstVerdict(completed.checks),
        source,
        report: completed,
      };
      setHistory((prev) => {
        const next = [entry, ...prev].slice(0, 30);
        saveHistory(next, scopedUserEmail);
        return next;
      });
    },
    [scopedUserEmail],
  );

  const runSampleAudit = useCallback(
    async (sampleId: string, options?: { forceRefresh?: boolean; switchToHome?: boolean }) => {
      streamAbortRef.current?.abort();
      const controller = new AbortController();
      streamAbortRef.current = controller;

      setActivePacketId(sampleId);
      if (session?.authMode === "demo") {
        saveActivePacketId(sampleId);
      }
      if (options?.switchToHome) setActiveView("home");

      setIsRunning(true);
      setReport(null);
      setSelectedCheckId(null);
      setCurrentInteractionId(null);
      setAuditError(null);
      setTraceSteps([]);
      setFollowUpError(null);
      setDrawerOpen(false);
      setDrawerFocusCoord(null);

      try {
        await streamAudit({
          sampleId,
          forceRefresh: options?.forceRefresh,
          signal: controller.signal,
          onTrace: (step) => {
            setTraceSteps((prev) => {
              const idx = prev.findIndex((s) => s.step_id === step.step_id);
              if (idx >= 0) {
                const updated = [...prev];
                updated[idx] = step;
                return updated;
              }
              return [...prev, step];
            });
          },
          onReport: (completed) => {
            setReport(completed);
            setCurrentInteractionId(completed.interaction_id || null);
            const firstCheck = sortChecksExceptionFirst(completed.checks)[0] ?? null;
            setSelectedCheckId(firstCheck?.check_id ?? null);
            if (completed.trace_steps?.length) {
              setTraceSteps(completed.trace_steps);
            }
            recordHistoryRun(completed, "sample");
          },
          onError: () => {
            setAuditError(GENERIC_AUDIT_ERROR);
            setTraceSteps((prev) => {
              if (prev[prev.length - 1]?.status === "failed") return prev;
              return [
                ...prev,
                {
                  step_id: `err-${Date.now()}`,
                  stage: "error",
                  label: "Verification Interrupted",
                  status: "failed",
                  detail: "Unable to complete report synthesis. Please retry.",
                  timestamp: new Date().toISOString(),
                },
              ];
            });
          },
        });
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setAuditError(GENERIC_AUDIT_ERROR);
      } finally {
        if (streamAbortRef.current === controller) {
          setIsRunning(false);
        }
      }
    },
    [recordHistoryRun, session?.authMode],
  );

  const runCustomUploadAudit = useCallback(async () => {
    if (!pdfFile || !xlsxFile) return;

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setUploadOpen(false);
    setActiveView("home");
    setActivePacketId(null);
    setIsRunning(true);
    setReport(null);
    setSelectedCheckId(null);
    setCurrentInteractionId(null);
    setAuditError(null);
    setTraceSteps([]);
    setFollowUpError(null);
    setDrawerOpen(false);
    setDrawerFocusCoord(null);

    try {
      await streamAudit({
        pdfFile,
        xlsxFile,
        signal: controller.signal,
        onTrace: (step) => {
          setTraceSteps((prev) => {
            const idx = prev.findIndex((s) => s.step_id === step.step_id);
            if (idx >= 0) {
              const updated = [...prev];
              updated[idx] = step;
              return updated;
            }
            return [...prev, step];
          });
        },
        onReport: (completed) => {
          setReport(completed);
          setCurrentInteractionId(completed.interaction_id || null);
          const firstCheck = sortChecksExceptionFirst(completed.checks)[0] ?? null;
          setSelectedCheckId(firstCheck?.check_id ?? null);
          if (completed.trace_steps?.length) {
            setTraceSteps(completed.trace_steps);
          }
          recordHistoryRun(completed, "upload");
        },
        onError: () => {
          setAuditError(GENERIC_AUDIT_ERROR);
          setTraceSteps((prev) => {
            if (prev[prev.length - 1]?.status === "failed") return prev;
            return [
              ...prev,
              {
                step_id: `err-${Date.now()}`,
                stage: "error",
                label: "Verification Interrupted",
                status: "failed",
                detail: "Unable to complete report synthesis. Please retry.",
                timestamp: new Date().toISOString(),
              },
            ];
          });
        },
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setAuditError(GENERIC_AUDIT_ERROR);
    } finally {
      if (streamAbortRef.current === controller) {
        setIsRunning(false);
      }
    }
  }, [pdfFile, xlsxFile, recordHistoryRun]);

  // Auto-run active packet ONLY in demo mode so judge 1-click demo loads Infosys immediately.
  useEffect(() => {
    if (route !== "/dashboard") return;
    if (session?.authMode !== "demo") return;
    if (autoRunTriggeredRef.current) return;
    if (samplesLoading) return;
    if (samples.length === 0) return;
    if (report || isRunning) return;

    autoRunTriggeredRef.current = true;
    const preferred =
      activePacketId && samples.some((s) => s.sample_id === activePacketId)
        ? activePacketId
        : samples[0].sample_id;
    void runSampleAudit(preferred);
  }, [route, session?.authMode, samplesLoading, samples, report, isRunning, activePacketId, runSampleAudit]);

  const handleEnterDemo = useCallback(() => {
    const nextSession: AuthSession = { authMode: "demo", activeUserEmail: null };
    saveAuthSession(nextSession);
    setSession(nextSession);
    hydrateWorkspace(nextSession);
    handleNavigate("/dashboard");
  }, [handleNavigate, hydrateWorkspace]);

  const handleAuthSuccess = useCallback(
    (user: StoredUserRecord) => {
      const nextSession: AuthSession = { authMode: "account", activeUserEmail: user.email };
      saveAuthSession(nextSession);
      setSession(nextSession);
      hydrateWorkspace(nextSession);
      handleNavigate("/dashboard");
    },
    [handleNavigate, hydrateWorkspace],
  );

  const handleSaveProfile = useCallback(
    (updated: UserProfile) => {
      if (session?.authMode === "account" && session.activeUserEmail) {
        const savedUser = updateRegisteredUser(session.activeUserEmail, {
          firstName: updated.firstName,
          lastName: updated.lastName,
          company: updated.company,
          industry: updated.industry,
        });
        setProfile(savedUser ? userRecordToProfile(savedUser) : updated);
        setActiveView("home");
        handleNavigate("/dashboard");
        return;
      }

      const saved = saveProfile(updated);
      setProfile(saved);
      setActiveView("home");
      handleNavigate("/dashboard");
      if (saved.defaultPacketId && saved.defaultPacketId !== activePacketId) {
        autoRunTriggeredRef.current = true;
        void runSampleAudit(saved.defaultPacketId);
      }
    },
    [session, activePacketId, handleNavigate, runSampleAudit],
  );

  const handleChangeRole = useCallback(
    (nextRole: RoleLens) => {
      setRole(nextRole);
      saveRole(nextRole, scopedUserEmail);
    },
    [scopedUserEmail],
  );

  const handleResetWorkspace = useCallback(() => {
    streamAbortRef.current?.abort();

    if (session?.authMode === "account" && session.activeUserEmail) {
      clearUserWorkspaceData(session.activeUserEmail);
      setRole("auditor");
      setHistory([]);
      setFollowUps([]);
      setReport(null);
      setSelectedCheckId(null);
      setTraceSteps([]);
      setCurrentInteractionId(null);
      setAuditError(null);
      setFollowUpError(null);
      setPdfFile(null);
      setXlsxFile(null);
      setDrawerOpen(false);
      setDrawerFocusCoord(null);
      setActivePacketId(null);
      setActiveView("home");
      return;
    }

    resetAllDemoData();
    const demoSession: AuthSession = { authMode: "demo", activeUserEmail: null };
    saveAuthSession(demoSession);
    setSession(demoSession);
    setProfile(DEFAULT_PROFILE);
    setRole("auditor");
    setHistory([]);
    setFollowUps([]);
    setReport(null);
    setSelectedCheckId(null);
    setTraceSteps([]);
    setCurrentInteractionId(null);
    setAuditError(null);
    setFollowUpError(null);
    setPdfFile(null);
    setXlsxFile(null);
    setDrawerOpen(false);
    setDrawerFocusCoord(null);
    setActivePacketId(DEFAULT_PROFILE.defaultPacketId);
    setActiveView("home");
    autoRunTriggeredRef.current = true;
    if (samples.length > 0) {
      const id = samples.some((s) => s.sample_id === DEFAULT_PROFILE.defaultPacketId)
        ? DEFAULT_PROFILE.defaultPacketId
        : samples[0].sample_id;
      void runSampleAudit(id);
    }
  }, [session, samples, runSampleAudit]);

  const handleLogout = useCallback(() => {
    streamAbortRef.current?.abort();
    saveAuthSession(null);
    setSession(null);
    setReport(null);
    setSelectedCheckId(null);
    setTraceSteps([]);
    setCurrentInteractionId(null);
    setActivePacketId(null);
    setAuditError(null);
    setFollowUpError(null);
    setDrawerOpen(false);
    setDrawerFocusCoord(null);
    autoRunTriggeredRef.current = false;
    handleNavigate("/");
  }, [handleNavigate]);

  const handleSelectCheck = useCallback((check: ForensicCheckCard) => {
    setSelectedCheckId(check.check_id);
  }, []);

  const handleOpenProofDrawer = useCallback(
    (check?: ForensicCheckCard, focusCoord?: string) => {
      if (check) setSelectedCheckId(check.check_id);
      setDrawerFocusCoord(focusCoord ?? null);
      setDrawerOpen(true);
    },
    [],
  );

  const handleOpenHistoryRun = useCallback(
    (run: HistoryRun) => {
      if (run.report) {
        streamAbortRef.current?.abort();
        setIsRunning(false);
        setAuditError(null);
        setReport(run.report);
        setActivePacketId(run.packetId);
        setCurrentInteractionId(run.report.interaction_id || null);
        setTraceSteps(run.report.trace_steps || []);
        const firstCheck = sortChecksExceptionFirst(run.report.checks)[0] ?? null;
        setSelectedCheckId(firstCheck?.check_id ?? null);
        setActiveView("home");
      } else if (run.packetId) {
        void runSampleAudit(run.packetId, { switchToHome: true });
      }
    },
    [runSampleAudit],
  );

  const handleViewPacketResults = useCallback(
    (sampleId: string) => {
      if (report?.sample_id === sampleId) {
        setActiveView("home");
        return;
      }
      const existing = history.find((r) => r.packetId === sampleId && r.report);
      if (existing?.report) {
        handleOpenHistoryRun(existing);
        return;
      }
      void runSampleAudit(sampleId, { switchToHome: true });
    },
    [report, history, handleOpenHistoryRun, runSampleAudit],
  );

  const handleAskFollowUp = useCallback(
    async (question: string) => {
      const targetId = currentInteractionId || report?.interaction_id;
      if (!targetId) {
        setFollowUpError("Run a verification first before asking a follow-up question.");
        return;
      }
      setFollowUpLoading(true);
      setFollowUpError(null);
      try {
        const res = await sendFollowUp(targetId, question);
        setCurrentInteractionId(res.interaction_id);
        const packetName =
          (report?.sample_id && PACKET_SHORT_LABELS[report.sample_id]) ||
          report?.company_name ||
          "Active filing";
        const entry: FollowUpEntry = {
          id: `${res.interaction_id}-${Date.now()}`,
          packetName,
          auditId: report?.audit_id || "",
          response: res,
        };
        setFollowUps((prev) => {
          const next = [entry, ...prev].slice(0, 40);
          saveFollowUps(next, scopedUserEmail);
          return next;
        });
      } catch {
        setFollowUpError(GENERIC_FOLLOWUP_ERROR);
      } finally {
        setFollowUpLoading(false);
      }
    },
    [currentInteractionId, report, scopedUserEmail],
  );

  const handleRunVerificationClick = useCallback(() => {
    if (role === "reviewer") return;
    if (activePacketId) {
      void runSampleAudit(activePacketId, { forceRefresh: true });
    } else if (pdfFile && xlsxFile) {
      void runCustomUploadAudit();
    } else if (session?.authMode === "demo" && samples[0]) {
      void runSampleAudit(samples[0].sample_id);
    }
  }, [role, activePacketId, pdfFile, xlsxFile, session?.authMode, samples, runSampleAudit, runCustomUploadAudit]);

  const handleSelectView = useCallback((view: DashboardView) => {
    setActiveView(view);
    if (view === "checks") {
      setChecksHighlighted(true);
      setTimeout(() => setChecksHighlighted(false), 1200);
    }
  }, []);

  const selectedCheck = useMemo<ForensicCheckCard | null>(() => {
    if (!report || report.checks.length === 0) return null;
    if (selectedCheckId) {
      const match = report.checks.find((c) => c.check_id === selectedCheckId);
      if (match) return match;
    }
    return sortChecksExceptionFirst(report.checks)[0] ?? null;
  }, [report, selectedCheckId]);

  if (route === "/") {
    return <LandingPage onNavigate={handleNavigate} onEnterDemo={handleEnterDemo} />;
  }

  if (route === "/signin" || !session) {
    return (
      <SignInPage
        initialMode={signInMode}
        onNavigate={handleNavigate}
        onAuthSuccess={handleAuthSuccess}
        onEnterDemo={handleEnterDemo}
      />
    );
  }

  if (route === "/customize") {
    return (
      <CustomizePage
        authMode={authMode}
        profile={profile}
        samples={samples}
        onSave={handleSaveProfile}
        onCancel={() => handleNavigate("/dashboard")}
      />
    );
  }

  const isAccount = authMode === "account";
  const isReviewer = role === "reviewer";
  const isInvestor = role === "investor";
  const hasValidReport = Boolean(report && report.checks && report.checks.length > 0);
  const isInitialLoading = isRunning && !hasValidReport;
  const canRerun = Boolean(activePacketId || (pdfFile && xlsxFile) || (!isAccount && samples[0]));
  const showEmptyAccountHome = isAccount && !hasValidReport && !isRunning && !auditError;
  const showRunIncomplete = !isRunning && !hasValidReport && !showEmptyAccountHome && (Boolean(auditError) || !samplesLoading);
  const greetingName = isAccount
    ? (profile.firstName.trim() || "USER").toUpperCase()
    : profile.firstName.trim() || "Auditor";

  return (
    <DashboardShell
      authMode={authMode}
      profile={profile}
      role={role}
      activeView={activeView}
      samples={samples}
      activePacketId={activePacketId}
      activeReportId={report?.audit_id ?? null}
      isRunning={isRunning}
      history={history}
      passCount={report?.executive_summary.pass_count ?? 0}
      onChangeRole={handleChangeRole}
      onSelectView={handleSelectView}
      onSelectPacket={(id) => {
        autoRunTriggeredRef.current = true;
        void runSampleAudit(id, { switchToHome: true });
      }}
      onOpenUpload={() => {
        if (!isReviewer) setUploadOpen(true);
      }}
      onOpenHistoryRun={handleOpenHistoryRun}
      onNavigate={handleNavigate}
      onResetDemo={handleResetWorkspace}
      onLogout={handleLogout}
    >
      {serviceError && (
        <div
          className="at-card"
          style={{
            marginBottom: 14,
            padding: "12px 15px",
            borderColor: "var(--red-border)",
            background: "var(--red-bg)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <span style={{ fontSize: 13, color: "var(--red)" }}>{serviceError}</span>
          <PillButton type="button" variant="subtle" size="sm" onClick={() => void loadSampleCatalog()}>
            Retry
          </PillButton>
        </div>
      )}

      {activeView === "home" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 1040 }}>
          {/* Welcome row */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h1
              style={{
                margin: 0,
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: "-0.02em",
                color: "#ffffff",
              }}
            >
              Welcome, {greetingName}
            </h1>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <PillButton
                  type="button"
                  variant="blue"
                  size="sm"
                  disabled={isReviewer || isRunning || !canRerun}
                  title={isReviewer ? "Reviewer role is read-only" : undefined}
                  onClick={handleRunVerificationClick}
                >
                  <Play size={12} fill="currentColor" />
                  <span>{isRunning ? "Running…" : "Run verification"}</span>
                </PillButton>

                <PillButton
                  type="button"
                  variant="subtle"
                  size="sm"
                  disabled={isReviewer || isRunning}
                  title={isReviewer ? "Reviewer role is read-only" : undefined}
                  onClick={() => setUploadOpen(true)}
                >
                  <Upload size={13} />
                  <span>Upload filing</span>
                </PillButton>

                <PillButton
                  type="button"
                  variant="subtle"
                  size="sm"
                  disabled={!report}
                  onClick={() => report && exportAuditReport(report, isInvestor)}
                >
                  <Download size={13} />
                  <span>{isInvestor ? "Export summary" : "Export report"}</span>
                </PillButton>
              </div>

              <button
                type="button"
                onClick={() => handleNavigate("/customize")}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--accent-link)",
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: "pointer",
                  padding: "4px 2px",
                }}
              >
                {isAccount ? "Edit profile" : "Customize"}
              </button>
            </div>
          </div>

          {auditError && (
            <div
              className="at-card"
              style={{
                padding: "12px 15px",
                borderColor: "var(--red-border)",
                background: "var(--red-bg)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <span style={{ fontSize: 13, color: "var(--red)" }}>{auditError}</span>
              <PillButton
                type="button"
                variant="subtle"
                size="sm"
                disabled={isReviewer || !canRerun}
                onClick={handleRunVerificationClick}
              >
                Retry
              </PillButton>
            </div>
          )}

          {/* Live SSE trace console (collapses cleanly when run completes) */}
          <TraceConsole steps={traceSteps} isRunning={isRunning} />

          {showEmptyAccountHome ? (
            <div
              className="at-card"
              style={{
                padding: "36px 24px",
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 14,
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: "var(--surface-raised)",
                  border: "1px solid var(--border-strong)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--accent-link)",
                }}
              >
                <Upload size={18} />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 540 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "#ffffff" }}>
                  No filings verified yet
                </h2>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--text-muted)" }}>
                  No filings verified yet — upload a paired PDF report and Excel workbook to run
                  your first forensic audit
                </p>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14, paddingTop: 4 }}>
                <PillButton
                  type="button"
                  variant="blue"
                  size="sm"
                  disabled={isReviewer}
                  title={isReviewer ? "Reviewer role is read-only" : undefined}
                  onClick={() => setUploadOpen(true)}
                >
                  <Upload size={13} />
                  <span>Upload filing</span>
                </PillButton>

                <button
                  type="button"
                  onClick={() => setActiveView("packets")}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--accent-link)",
                    fontSize: 13,
                    fontWeight: 500,
                    textDecoration: "underline",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Or load a verified sample filing
                </button>
              </div>
            </div>
          ) : showRunIncomplete ? (
            <div
              className="at-card"
              style={{
                padding: "32px 24px",
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: "var(--red-bg)",
                  border: "1px solid var(--red-border)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--red)",
                }}
              >
                <AlertCircle size={18} />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5, maxWidth: 520 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "#ffffff" }}>
                  Run incomplete
                </h2>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--text-muted)" }}>
                  Verification did not complete for this filing. No integrity score or verdicts were
                  recorded.
                </p>
              </div>
              <PillButton
                type="button"
                variant="blue"
                size="sm"
                disabled={isReviewer || !canRerun}
                onClick={handleRunVerificationClick}
              >
                Retry
              </PillButton>
            </div>
          ) : (
            <>
              {/* Main grid: Integrity Score Card + Exception-first Checks Panel */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "stretch" }}>
                <IntegrityCard
                  report={hasValidReport ? report : null}
                  role={role}
                  isLoading={isInitialLoading || (!hasValidReport && !isAccount && samplesLoading)}
                  onSelectCheck={handleSelectCheck}
                />
                <ChecksPanel
                  checks={hasValidReport && report ? report.checks : []}
                  selectedCheckId={selectedCheck?.check_id ?? null}
                  isLoading={isInitialLoading || (!hasValidReport && !isAccount && samplesLoading)}
                  highlighted={checksHighlighted}
                  onSelectCheck={handleSelectCheck}
                  onViewAll={() => setActiveView("checks")}
                />
              </div>

              {/* Inline Performance Detail + Proof */}
              {hasValidReport && report && (
                <PerformanceDetail
                  check={selectedCheck}
                  role={role}
                  onOpenDrawer={(focusCoord) =>
                    handleOpenProofDrawer(selectedCheck ?? undefined, focusCoord)
                  }
                />
              )}
            </>
          )}
        </div>
      )}

      {activeView === "history" && (
        <HistoryView runs={history} onOpenRun={handleOpenHistoryRun} />
      )}

      {activeView === "checks" && (
        <ChecksView
          checks={hasValidReport && report ? report.checks : []}
          onSelectAndGoHome={(chk) => {
            setSelectedCheckId(chk.check_id);
            setActiveView("home");
          }}
          onOpenProof={(chk) => handleOpenProofDrawer(chk)}
        />
      )}

      {activeView === "packets" && (
        <PacketsView
          authMode={authMode}
          samples={samples}
          history={history}
          activePacketId={activePacketId}
          role={role}
          isRunning={isRunning}
          onRunPacket={(sampleId) => {
            autoRunTriggeredRef.current = true;
            void runSampleAudit(sampleId, { switchToHome: true });
          }}
          onViewResults={handleViewPacketResults}
          onOpenHistoryRun={handleOpenHistoryRun}
          onOpenUpload={() => {
            if (!isReviewer) setUploadOpen(true);
          }}
        />
      )}

      {activeView === "proof" && (
        <ProofView
          report={report}
          selectedCheck={selectedCheck}
          role={role}
          traceSteps={traceSteps}
          isRunning={isRunning}
          onSelectCheck={handleSelectCheck}
        />
      )}

      {activeView === "followup" && (
        <FollowUpView
          interactionId={currentInteractionId || report?.interaction_id || null}
          suggestedQuestions={report?.suggested_questions ?? []}
          entries={followUps}
          isSubmitting={followUpLoading}
          error={followUpError}
          onAsk={(q) => void handleAskFollowUp(q)}
        />
      )}

      <ProofDrawer
        open={drawerOpen}
        check={selectedCheck}
        sampleId={report?.sample_id ?? null}
        auditId={report?.audit_id ?? null}
        role={role}
        initialFocusCoord={drawerFocusCoord}
        onClose={() => setDrawerOpen(false)}
      />

      <UploadModal
        open={uploadOpen}
        pdfFile={pdfFile}
        xlsxFile={xlsxFile}
        onSelectPdf={setPdfFile}
        onSelectXlsx={setXlsxFile}
        onSubmit={() => void runCustomUploadAudit()}
        onClose={() => setUploadOpen(false)}
      />
    </DashboardShell>
  );
}

export default App;
