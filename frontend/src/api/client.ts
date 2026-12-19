/**
 * Typed REST and Server-Sent Events (SSE) client for the AuditTrace AI backend.
 *
 * Uses relative `/api` paths proxied to FastAPI in dev and served from the same
 * origin in production Cloud Run containers. Buffers SSE frames across chunk
 * boundaries to safely handle multi-minute high-thinking Gemini 4 streams.
 */

import type {
  AuditReport,
  AuditTraceStep,
  FollowUpResponse,
  HealthStatus,
  SamplePacketInfo,
  StreamErrorPayload,
  WorkbookSlice,
} from "../types/audit";

async function parseJsonError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string; message?: string };
    return body.detail || body.message || `Request failed (${response.status})`;
  } catch {
    return `Request failed with HTTP ${response.status}`;
  }
}

export async function fetchHealth(): Promise<HealthStatus> {
  const response = await fetch("/api/health");
  if (!response.ok) {
    throw new Error(await parseJsonError(response));
  }
  return (await response.json()) as HealthStatus;
}

export async function fetchSamples(): Promise<SamplePacketInfo[]> {
  const response = await fetch("/api/samples");
  if (!response.ok) {
    throw new Error(await parseJsonError(response));
  }
  return (await response.json()) as SamplePacketInfo[];
}

export interface StreamAuditParams {
  sampleId?: string;
  pdfFile?: File;
  xlsxFile?: File;
  signal?: AbortSignal;
  onTrace: (step: AuditTraceStep) => void;
  onReport: (report: AuditReport) => void;
  onError: (err: StreamErrorPayload) => void;
  onDone?: (meta: { audit_id: string; interaction_id: string }) => void;
}

/**
 * Dispatch a forensic audit request and stream SSE events in real time.
 */
export async function streamAudit({
  sampleId,
  pdfFile,
  xlsxFile,
  signal,
  onTrace,
  onReport,
  onError,
  onDone,
}: StreamAuditParams): Promise<void> {
  const formData = new FormData();
  if (sampleId) {
    formData.append("sample_id", sampleId);
  } else {
    if (pdfFile) formData.append("pdf_file", pdfFile);
    if (xlsxFile) formData.append("xlsx_file", xlsxFile);
  }

  const response = await fetch("/api/audit/stream", {
    method: "POST",
    body: formData,
    signal,
  });

  if (!response.ok) {
    throw new Error(await parseJsonError(response));
  }
  if (!response.body) {
    throw new Error("Server returned an empty event stream.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const dispatchFrame = (rawFrame: string) => {
    const trimmed = rawFrame.trim();
    if (!trimmed) return;

    let eventType = "message";
    const dataLines: string[] = [];

    for (const line of trimmed.split("\n")) {
      if (line.startsWith("event:")) {
        eventType = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");

    try {
      const parsed: unknown = JSON.parse(rawData);
      if (eventType === "trace") {
        onTrace(parsed as AuditTraceStep);
      } else if (eventType === "report") {
        onReport(parsed as AuditReport);
      } else if (eventType === "error") {
        onError(parsed as StreamErrorPayload);
      } else if (eventType === "done" && onDone) {
        onDone(parsed as { audit_id: string; interaction_id: string });
      }
    } catch {
      onError({
        code: "SSE_PARSE_ERROR",
        message: "Received an unreadable event frame from the audit stream.",
      });
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const frame = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      dispatchFrame(frame);
      boundary = buffer.indexOf("\n\n");
    }
  }

  const tail = (buffer + decoder.decode()).replace(/\r\n/g, "\n").trim();
  if (tail) {
    dispatchFrame(tail);
  }
}

export async function sendFollowUp(
  interactionId: string,
  question: string,
  signal?: AbortSignal,
): Promise<FollowUpResponse> {
  const response = await fetch("/api/followup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ interaction_id: interactionId, question }),
    signal,
  });

  if (!response.ok) {
    throw new Error(await parseJsonError(response));
  }
  return (await response.json()) as FollowUpResponse;
}

export async function fetchWorkbookSlice(params: {
  sheet: string;
  cell?: string;
  sampleId?: string | null;
  auditId?: string | null;
  radius?: number;
}): Promise<WorkbookSlice> {
  const qs = new URLSearchParams({ sheet: params.sheet });
  if (params.cell) qs.set("cell", params.cell);
  if (params.sampleId) qs.set("sample_id", params.sampleId);
  else if (params.auditId) qs.set("audit_id", params.auditId);
  if (params.radius) qs.set("radius", String(params.radius));

  const response = await fetch(`/api/workbook-slice?${qs.toString()}`);
  if (!response.ok) {
    throw new Error(await parseJsonError(response));
  }
  return (await response.json()) as WorkbookSlice;
}
