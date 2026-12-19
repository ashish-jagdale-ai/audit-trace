/**
 * Main workspace orchestrator for AuditTrace AI.
 *
 * Connects the Dark/Light Institutional Forensic Terminal to `/api/health`,
 * `/api/samples`, live SSE streaming on `/api/audit/stream`, Recharts analytics,
 * the interactive Excel mini-grid Proof Drawer, and stateful follow-ups.
 */

import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { fetchHealth, fetchSamples, sendFollowUp, streamAudit } from "./api/client";
import { AgentTracePanel } from "./components/AgentTracePanel";
import { ExecutiveSummaryStrip } from "./components/ExecutiveSummaryStrip";
import { FollowUpPanel } from "./components/FollowUpPanel";
import { ForensicChartsPanel } from "./components/ForensicChartsPanel";
import { ForensicSpecMatrix } from "./components/ForensicSpecMatrix";
import { Header } from "./components/Header";
import { ProofDrawer } from "./components/ProofDrawer";
import { ScorecardGrid } from "./components/ScorecardGrid";
import { UploadAndSampleBar } from "./components/UploadAndSampleBar";
import type {
  AuditReport,
  AuditTraceStep,
  FollowUpResponse,
  ForensicCheckCard,
  HealthStatus,
  SamplePacketInfo,
} from "./types/audit";

export function App() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("audittrace-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [samples, setSamples] = useState<SamplePacketInfo[]>([]);

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [xlsxFile, setXlsxFile] = useState<File | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [traceSteps, setTraceSteps] = useState<AuditTraceStep[]>([]);
  const [report, setReport] = useState<AuditReport | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [selectedCheck, setSelectedCheck] = useState<ForensicCheckCard | null>(null);

  const [currentInteractionId, setCurrentInteractionId] = useState<string | null>(null);
  const [followUpHistory, setFollowUpHistory] = useState<FollowUpResponse[]>([]);
  const [isFollowUpRunning, setIsFollowUpRunning] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") {
      root.classList.add("light");
    } else {
      root.classList.remove("light");
    }
    try {
      localStorage.setItem("audittrace-theme", theme);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [theme]);

  useEffect(() => {
    fetchHealth()
      .then((data) => {
        setHealth(data);
        setHealthError(null);
      })
      .catch((err: Error) => setHealthError(err.message));

    fetchSamples()
      .then(setSamples)
      .catch(() => setSamples([]));
  }, []);

  useEffect(() => {
    if (!isRunning) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    const startedAt = Date.now();
    setElapsedSeconds(0);
    timerRef.current = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isRunning]);

  const startAudit = async (opts: { sampleId?: string; pdf?: File; xlsx?: File }) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsRunning(true);
    setActiveSampleId(opts.sampleId ?? null);
    setTraceSteps([]);
    setReport(null);
    setSelectedCheck(null);
    setAuditError(null);
    setCurrentInteractionId(null);
    setFollowUpHistory([]);
    setFollowUpError(null);

    try {
      await streamAudit({
        sampleId: opts.sampleId,
        pdfFile: opts.pdf,
        xlsxFile: opts.xlsx,
        signal: controller.signal,
        onTrace: (step) => setTraceSteps((prev) => [...prev, step]),
        onReport: (nextReport) => {
          setReport(nextReport);
          setCurrentInteractionId(nextReport.interaction_id);
        },
        onError: (err) => setAuditError(err.message),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setAuditError("Audit cancelled by user.");
      } else {
        setAuditError(err instanceof Error ? err.message : "Failed to complete audit stream.");
      }
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  };

  const handleAskFollowUp = async (question: string) => {
    if (!currentInteractionId || isFollowUpRunning) return;
    setIsFollowUpRunning(true);
    setFollowUpError(null);
    try {
      const response = await sendFollowUp(currentInteractionId, question);
      setFollowUpHistory((prev) => [...prev, response]);
      setCurrentInteractionId(response.interaction_id);
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : "Follow-up verification failed.");
    } finally {
      setIsFollowUpRunning(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Header
        health={health}
        healthError={healthError}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 space-y-6">
        <UploadAndSampleBar
          samples={samples}
          pdfFile={pdfFile}
          xlsxFile={xlsxFile}
          activeSampleId={activeSampleId}
          isRunning={isRunning}
          onSelectPdf={setPdfFile}
          onSelectXlsx={setXlsxFile}
          onRunUpload={() => {
            if (pdfFile && xlsxFile) {
              void startAudit({ pdf: pdfFile, xlsx: xlsxFile });
            }
          }}
          onRunSample={(sampleId) => void startAudit({ sampleId })}
          onCancel={() => abortRef.current?.abort()}
        />

        {auditError && (
          <div className="flex items-start gap-3 rounded-xl border border-flag-border bg-flag-bg px-4 py-3.5 text-sm text-flag">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{auditError}</span>
          </div>
        )}

        <AgentTracePanel
          steps={traceSteps}
          isRunning={isRunning}
          elapsedSeconds={elapsedSeconds}
          executionMode={
            report?.execution_mode ??
            (activeSampleId ? "deterministic_checks_hydrogen" : "gemini_neon_planner")
          }
          cached={report?.cached}
        />

        {!report && !isRunning && traceSteps.length === 0 && <ForensicSpecMatrix />}

        {report && (
          <>
            <ExecutiveSummaryStrip report={report} />

            <ForensicChartsPanel report={report} />

            <ScorecardGrid
              checks={report.checks}
              selectedCheckId={selectedCheck?.check_id ?? null}
              onInspect={setSelectedCheck}
            />

            {currentInteractionId && (
              <FollowUpPanel
                interactionId={currentInteractionId}
                suggestedQuestions={report.suggested_questions}
                history={followUpHistory}
                isSubmitting={isFollowUpRunning}
                error={followUpError}
                onAsk={(q) => void handleAskFollowUp(q)}
              />
            )}
          </>
        )}
      </main>

      <ProofDrawer
        check={selectedCheck}
        sampleId={report?.sample_id ?? null}
        auditId={report?.audit_id ?? null}
        onClose={() => setSelectedCheck(null)}
      />
    </div>
  );
}

export default App;
