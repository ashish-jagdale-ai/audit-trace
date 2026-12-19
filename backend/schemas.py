"""Pydantic v2 data contracts for AuditTrace AI.

Defines the structured schemas shared across deterministic checks, parsers,
the Gemini Interactions API formatters (via `model_json_schema()`), FastAPI
REST/SSE responses, and the React frontend.
"""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

CheckStatus = Literal["pass", "watch", "red_flag", "needs_source"]

CheckId = Literal[
    "cash_conversion",
    "receivables_divergence",
    "footnote_reconciliation",
    "related_party_exposure",
    "cross_footing_audit",
]

TraceStatus = Literal["running", "completed", "warning", "failed"]


class ExcelCitation(BaseModel):
    """Exact Excel cell coordinate citation backing a forensic claim."""

    sheet: str = Field(description="Exact Excel worksheet name, e.g. CashFlow.")
    cell: str = Field(description="Exact A1 cell reference, e.g. C11 or D18.")
    coordinate: str = Field(
        description="Combined Sheet!Cell reference, e.g. Schedules!C11."
    )
    label: str = Field(description="Row or line-item label describing the cell.")
    value: str = Field(description="Formatted numeric/string value in the cell.")
    formula: Optional[str] = Field(
        default=None, description="Raw Excel formula if present, e.g. =SUM(C5:C9)."
    )


class PdfCitation(BaseModel):
    """Exact PDF page and verbatim supporting quote backing a forensic claim."""

    page: int = Field(description="1-indexed PDF page number.")
    section: str = Field(
        description="Footnote or section heading, e.g. Note 14 — Leases & Borrowings."
    )
    quote: str = Field(
        description="Verbatim excerpt copied directly from the PDF page text."
    )


class ProofDetail(BaseModel):
    """Deterministic proof payload rendered in the frontend Slide-Over Proof Drawer."""

    python_code: str = Field(
        description="Executed Python code snippet computing the check's metrics."
    )
    python_stdout: str = Field(
        description="Exact stdout printed by deterministic Python execution."
    )
    excel_citations: List[ExcelCitation] = Field(
        default_factory=list,
        description="Exact Excel cell coordinates referenced by the check.",
    )
    pdf_citations: List[PdfCitation] = Field(
        default_factory=list,
        description="Exact PDF page numbers and verbatim quotes referenced by the check.",
    )
    methodology: str = Field(
        description="Brief explanation of the forensic formula and threshold rule applied."
    )


class MetricPair(BaseModel):
    """Compact metric pill displayed inside a ForensicCheckCard."""

    label: str = Field(description="Short metric label, e.g. OCF / PAT Ratio.")
    value: str = Field(description="Formatted metric value, e.g. 0.63x or +58.0%.")
    delta: Optional[str] = Field(
        default=None, description="Optional comparison delta, e.g. vs +14.0% Rev."
    )


class ForensicCheckCard(BaseModel):
    """Single forensic verification scorecard item backed by ProofDetail."""

    check_id: CheckId = Field(description="Canonical identifier of the forensic check.")
    title: str = Field(description="Display title of the forensic check.")
    status: CheckStatus = Field(
        description="Verdict: pass, watch, red_flag, or needs_source."
    )
    headline_metric: str = Field(
        description="Primary quantified delta or ratio, e.g. 1.21x or Needs source."
    )
    summary: str = Field(
        description="Concise 1-2 sentence analyst finding grounded in computed numbers."
    )
    threshold_rule: str = Field(
        description="Exact Pass/Watch/Red Flag threshold used to assign the status."
    )
    key_metrics: List[MetricPair] = Field(
        default_factory=list,
        description="Up to 4 key deterministic metrics supporting the verdict.",
    )
    proof: ProofDetail = Field(
        description="Full executable Python, Excel cell, and PDF footnote evidence."
    )


class ExecutiveSummary(BaseModel):
    """High-level audit scorecard summary strip."""

    overall_verdict: CheckStatus = Field(
        description="Overall filing verdict derived from the 5 forensic checks."
    )
    pass_count: int = Field(description="Count of checks with status=pass.")
    watch_count: int = Field(description="Count of checks with status=watch.")
    red_flag_count: int = Field(description="Count of checks with status=red_flag.")
    needs_source_count: int = Field(
        default=0, description="Count of checks with status=needs_source."
    )
    headline: str = Field(
        description="One-sentence executive takeaway for analysts and judges."
    )
    key_risks: List[str] = Field(
        default_factory=list,
        description="Concise list of top verified risks (or confirmation of clean filing).",
    )


class AuditReportPayload(BaseModel):
    """Structured JSON payload enforced in Stage 2 (Gemini 4 Hydrogen formatter).

    Kept deliberately clean and free of server-generated metadata so
    `AuditReportPayload.model_json_schema()` stays compact and reliable.
    """

    company_name: str = Field(description="Legal name of the reporting company.")
    fiscal_period: str = Field(description="Reporting period, e.g. FY26 (vs FY25).")
    currency_unit: str = Field(description="Monetary unit, e.g. ₹ Crore.")
    executive_summary: ExecutiveSummary = Field(
        description="Roll-up summary across all five forensic checks."
    )
    checks: List[ForensicCheckCard] = Field(
        description="Exactly five forensic checks covering all AuditTrace categories."
    )
    suggested_questions: List[str] = Field(
        default_factory=list,
        description="Three concise high-value follow-up questions anchored to this filing.",
    )


class SampleNarrativePayload(BaseModel):
    """Compact narrative-only JSON schema for fast (<15s) built-in sample runs.

    Numbers, verdicts, Python code/stdout, and citations are locked deterministically
    in `backend/checks.py`; Gemini 4 Hydrogen writes ONLY these concise prose fields.
    """

    executive_headline: str = Field(
        description="One crisp institutional takeaway sentence referencing exact locked numbers."
    )
    key_risks: List[str] = Field(
        description="2 to 4 concise bullet takeaways summarizing risks or clean/missing items."
    )
    cash_conversion_summary: str = Field(
        description="1-2 sentence analyst note explaining the locked Cash Conversion result."
    )
    receivables_divergence_summary: str = Field(
        description="1-2 sentence analyst note explaining the locked Receivables Divergence result."
    )
    footnote_reconciliation_summary: str = Field(
        description="1-2 sentence analyst note explaining the locked Footnote Debt Reconciliation result."
    )
    related_party_exposure_summary: str = Field(
        description="1-2 sentence analyst note explaining the locked Related-Party Exposure result."
    )
    cross_footing_audit_summary: str = Field(
        description="1-2 sentence analyst note explaining the locked Cross-Footing Audit result."
    )


class AuditTraceStep(BaseModel):
    """Single observable execution step streamed via Server-Sent Events (SSE)."""

    step_id: str
    stage: str
    label: str
    status: TraceStatus
    detail: str
    timestamp: str
    duration_ms: Optional[float] = None


class AuditReport(AuditReportPayload):
    """Complete AuditReport returned at the end of `/api/audit/stream`."""

    audit_id: str
    interaction_id: str
    planner_model: str
    formatter_model: str
    source_pdf_name: str
    source_xlsx_name: str
    sample_id: Optional[str] = None
    execution_mode: str = Field(
        default="gemini_neon_planner",
        description="Pipeline path used: 'deterministic_checks_hydrogen' or 'gemini_neon_planner'.",
    )
    cached: bool = Field(
        default=False,
        description="True when served directly from in-memory built-in packet cache.",
    )
    trace_steps: List[AuditTraceStep] = Field(default_factory=list)
    generated_at: str


class FollowUpRequest(BaseModel):
    """Request payload for stateful drill-down questions via `previous_interaction_id`."""

    interaction_id: str = Field(
        min_length=1,
        description="Active Gemini Interactions API interaction_id from the audit session.",
    )
    question: str = Field(
        min_length=2,
        max_length=2000,
        description="Analyst or judge follow-up question requiring deterministic verification.",
    )


class FollowUpFormattedPayload(BaseModel):
    """Strict markdown-free JSON payload produced for `/api/followup` UI rendering."""

    headline_metric: str = Field(
        description="Single concise quantified takeaway, e.g. 'Debt-to-Equity: 0.340x → 0.358x (+0.018x with leases)'."
    )
    answer_summary: str = Field(
        description=(
            "Clean plain-text paragraphs explaining the computed result. "
            "Strictly NO markdown syntax: no **, no | pipe tables, no # headings, no backticks, and no code fences."
        )
    )
    table_columns: List[str] = Field(
        default_factory=list,
        description="Column headers for the structured breakdown table, e.g. ['Metric', 'Excl. Leases', 'Incl. Leases'].",
    )
    table_rows: List[List[str]] = Field(
        default_factory=list,
        description="Rows matching table_columns length with formatted numeric values.",
    )
    excel_citations: List[str] = Field(
        default_factory=list,
        description="Cited Excel coordinates as concise strings, e.g. 'BalanceSheet!C18 (₹3,40,000 Cr)'.",
    )
    pdf_citations: List[str] = Field(
        default_factory=list,
        description="Cited PDF page & note references as concise strings, e.g. 'Page 3 · Note 7'.",
    )


class FollowUpResponse(BaseModel):
    """Verified structured follow-up response with fresh Python execution proof."""

    interaction_id: str
    previous_interaction_id: str
    question: str
    model: str
    headline_metric: str = ""
    answer_summary: str = ""
    table_columns: List[str] = Field(default_factory=list)
    table_rows: List[List[str]] = Field(default_factory=list)
    python_code: str = ""
    python_stdout: str = ""
    thought_summary: str = ""
    excel_citations: List[str] = Field(default_factory=list)
    pdf_citations: List[str] = Field(default_factory=list)
    generated_at: str


class SamplePacketInfo(BaseModel):
    """Metadata describing a built-in downloadable corporate filing sample packet."""

    sample_id: str
    tier: Literal["primary", "secondary"] = "primary"
    title: str
    subtitle: str
    company_name: str
    fiscal_period: str
    currency_unit: str
    expected_profile: Literal["anomalies", "clean", "stress"]
    badge_summary: str = ""
    pdf_filename: str
    xlsx_filename: str
    pdf_url: str
    xlsx_url: str
    description: str
    suggested_questions: List[str] = Field(default_factory=list)
    files_ready: bool = False
