/**
 * TypeScript contracts mirroring backend Pydantic schemas (`backend/schemas.py`).
 *
 * Keeps all REST responses, Server-Sent Events (SSE) trace steps, forensic
 * check cards, proof drawer evidence, and stateful follow-up payloads strongly typed.
 */

export type CheckStatus = "pass" | "watch" | "red_flag" | "needs_source";

export type CheckId =
  | "cash_conversion"
  | "receivables_divergence"
  | "footnote_reconciliation"
  | "related_party_exposure"
  | "cross_footing_audit";

export type TraceStatus = "running" | "completed" | "warning" | "failed";

export interface ExcelCitation {
  sheet: string;
  cell: string;
  coordinate: string;
  label: string;
  value: string;
  formula?: string | null;
}

export interface PdfCitation {
  page: number;
  section: string;
  quote: string;
}

export interface ProofDetail {
  python_code: string;
  python_stdout: string;
  excel_citations: ExcelCitation[];
  pdf_citations: PdfCitation[];
  methodology: string;
}

export interface MetricPair {
  label: string;
  value: string;
  delta?: string | null;
}

export interface ForensicCheckCard {
  check_id: CheckId;
  title: string;
  status: CheckStatus;
  headline_metric: string;
  summary: string;
  threshold_rule: string;
  key_metrics: MetricPair[];
  proof: ProofDetail;
}

export interface ExecutiveSummary {
  overall_verdict: CheckStatus;
  pass_count: number;
  watch_count: number;
  red_flag_count: number;
  needs_source_count: number;
  headline: string;
  key_risks: string[];
}

export interface AuditTraceStep {
  step_id: string;
  stage: string;
  label: string;
  status: TraceStatus;
  detail: string;
  timestamp: string;
  duration_ms?: number | null;
}

export interface AuditReport {
  audit_id: string;
  interaction_id: string;
  company_name: string;
  fiscal_period: string;
  currency_unit: string;
  executive_summary: ExecutiveSummary;
  checks: ForensicCheckCard[];
  suggested_questions: string[];
  planner_model: string;
  formatter_model: string;
  source_pdf_name: string;
  source_xlsx_name: string;
  sample_id?: string | null;
  execution_mode: string;
  cached: boolean;
  trace_steps: AuditTraceStep[];
  generated_at: string;
}

export interface FollowUpResponse {
  interaction_id: string;
  previous_interaction_id: string;
  question: string;
  model: string;
  headline_metric: string;
  answer_summary: string;
  table_columns: string[];
  table_rows: string[][];
  python_code: string;
  python_stdout: string;
  thought_summary: string;
  excel_citations: string[];
  pdf_citations: string[];
  generated_at: string;
}

export interface SamplePacketInfo {
  sample_id: string;
  tier: "primary" | "secondary";
  title: string;
  subtitle: string;
  company_name: string;
  fiscal_period: string;
  currency_unit: string;
  expected_profile: "anomalies" | "clean" | "stress";
  badge_summary: string;
  pdf_filename: string;
  xlsx_filename: string;
  pdf_url: string;
  xlsx_url: string;
  description: string;
  suggested_questions: string[];
  files_ready: boolean;
}

export interface HealthStatus {
  status: string;
  service: string;
  api_key_configured: boolean;
  models: {
    planner: string;
    planner_thinking_level: string;
    formatter: string;
    formatter_thinking_level: string;
    followup: string;
    fallback: string;
  };
  timestamp: string;
}

export interface StreamErrorPayload {
  code: string;
  message: string;
}

export interface WorkbookSliceCell {
  cell: string;
  coordinate: string;
  display: string;
  formula: string | null;
  is_numeric: boolean;
}

export interface WorkbookSliceRow {
  row_number: number;
  cells: WorkbookSliceCell[];
}

export interface WorkbookSlice {
  sheet: string;
  focus_cell: string | null;
  columns: string[];
  column_headers: Record<string, string>;
  rows: WorkbookSliceRow[];
}
