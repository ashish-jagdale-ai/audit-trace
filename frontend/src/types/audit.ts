/**
 * TypeScript contracts for AuditTrace AI matching backend schemas and UI state.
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
  score?: number;
  executive_summary: ExecutiveSummary;
  checks: ForensicCheckCard[];
  suggested_questions: string[];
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
  headline_metric: string;
  answer_summary: string;
  table_columns: string[];
  table_rows: string[][];
  python_code: string;
  python_stdout: string;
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

export type AppRoute = "/" | "/signin" | "/customize" | "/dashboard";

export type DashboardView = "home" | "history" | "checks" | "packets" | "proof" | "followup";

export type RoleLens = "auditor" | "investor" | "analyst" | "reviewer";

export type IndustryOption = "Fintech" | "Banking" | "Audit & Assurance" | "Startup" | "Investing";

export type AuthMode = "demo" | "account";

export type SignInMode = "login" | "signup";

export interface StoredUserRecord {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  company: string;
  industry: IndustryOption;
  createdAt: string;
}

export interface AuthSession {
  authMode: AuthMode;
  activeUserEmail: string | null;
}

export interface UserProfile {
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  industry: IndustryOption;
  defaultPacketId: string;
}

export interface HistoryRun {
  id: string;
  timestamp: string;
  packetId: string | null;
  filingName: string;
  score: number;
  passCount: number;
  watchCount: number;
  redFlagCount: number;
  needsSourceCount: number;
  worstVerdict: CheckStatus;
  source: "sample" | "upload";
  report?: AuditReport;
}

export interface FollowUpEntry {
  id: string;
  packetName: string;
  auditId: string;
  response: FollowUpResponse;
}
