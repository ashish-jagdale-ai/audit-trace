/**
 * Main workspace orchestrator for AuditTrace AI.
 *
 * Connects the institutional fintech dashboard to `/api/health`, `/api/samples`,
 * live SSE streaming on `/api/audit/stream`, the slide-over Proof Drawer, and
 * stateful multi-turn follow-up queries on `/api/followup`.
 */

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Calculator, FileSearch, ShieldCheck } from "lucide-react";
import { fetchHealth, fetchSamples, sendFollowUp, streamAudit } from "./api/client";
import { AgentTracePanel } from "./components/AgentTracePanel";
import { ExecutiveSummaryStrip } from "./components/ExecutiveSummaryStrip";
import { FollowUpPanel } from "./components/FollowUpPanel";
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
      <Header health={health} healthError={healthError} />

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

        {!report && !isRunning && traceSteps.length === 0 && (
          <section
            aria-label="How verification works"
            className="grid gap-6 border-t border-line pt-6 sm:grid-cols-3"
          >
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                <FileSearch className="h-4 w-4 text-ink-secondary" />
                Coordinate and page grounding
              </div>
              <p className="text-sm leading-relaxed text-ink-muted">
                Every Excel cell is indexed with its exact formula and evaluated value alongside page-marked PDF footnote disclosures.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                <Calculator className="h-4 w-4 text-ink-secondary" />
                Sandboxed Python math
              </div>
              <p className="text-sm leading-relaxed text-ink-muted">
                Ratios, YoY deltas, DSO spikes, related-party shares, and subtotal cross-footing run deterministically in Python.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                <ShieldCheck className="h-4 w-4 text-ink-secondary" />
                Inspectable proof and follow-ups
              </div>
              <p className="text-sm leading-relaxed text-ink-muted">
                Review executed code, stdout, cell formulas, and verbatim PDF quotes in the Proof Drawer, then ask stateful recalculation questions.
              </p>
            </div>
          </section>
        )}

        {report && (
          <>
            <ExecutiveSummaryStrip report={report} />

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

      <ProofDrawer check={selectedCheck} onClose={() => setSelectedCheck(null)} />
    </div>
  );
}

export default App;
