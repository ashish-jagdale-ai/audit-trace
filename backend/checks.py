"""Deterministic pure-Python forensic verification engine for AuditTrace AI.

Computes ALL five forensic checks with exact calibrated thresholds for built-in
verified filing packets (never allowing an LLM to invent or guess ratios,
verdicts, or missing disclosures):

- Cash Conversion (OCF / PAT):
  Pass >= 0.80x | Watch 0.50x to <0.80x | Red Flag < 0.50x
- Receivables Divergence (Receivables YoY% - Revenue YoY%, in pts):
  Pass <= +10.0 pts | Watch > +10.0 to <= +30.0 pts | Red Flag > +30.0 pts
- Footnote-to-Table Debt Reconciliation (|Footnote Debt - BS Debt| / BS Debt):
  Pass <= 1.00% | Watch > 1.00% to <= 5.00% | Red Flag > 5.00%
- Related-Party Exposure (RPT / Revenue):
  Pass <= 10.0% | Watch > 10.0% to <= 15.0% | Red Flag > 15.0%
- Cross-Footing Audit (|Reported Total - Computed Sum|):
  Pass == 0 | Red Flag > 0
- Missing Disclosure Rule:
  Returns verdict `"needs_source"` when a required footnote or disclosure is
  absent from the filing (never defaults missing figures to 0).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from backend import config
from backend.logger import log_function_call
from backend.schemas import (
    AuditReportPayload,
    CheckStatus,
    ExcelCitation,
    ExecutiveSummary,
    ForensicCheckCard,
    MetricPair,
    PdfCitation,
    ProofDetail,
)

_FLOAT_EPS = 1e-6


def _fmt_inr(value: float, decimals: int = 0) -> str:
    """Format INR Crore numbers cleanly."""
    if decimals == 0 and abs(value - round(value)) < 1e-6:
        return f"₹{int(round(value)):,} Cr"
    return f"₹{value:,.{decimals}f} Cr"


def _fmt_pct(value: float, decimals: int = 2) -> str:
    """Format percentage strings consistently."""
    return f"{value:.{decimals}f}%"


def _fmt_num_compact(value: float) -> str:
    """Format a number without currency prefix for citation tables."""
    if abs(value - round(value)) < 1e-6:
        return f"{int(round(value)):,}"
    return f"{value:,.2f}"


@dataclass(frozen=True)
class VerifiedPacketInputs:
    """Structured financial inputs and exact citations for a verified filing packet."""

    sample_id: str
    company_name: str
    fiscal_period: str
    currency_unit: str
    # Check 1: Cash Conversion
    ocf: float
    pat: float
    # Check 2: Receivables Divergence
    revenue: float
    prev_revenue: float
    receivables: float
    prev_receivables: float
    # Check 3: Footnote-to-Table Debt Reconciliation (None => needs_source)
    bs_debt: Optional[float]
    footnote_debt: Optional[float]
    # Check 4: Related-Party Exposure (None => needs_source)
    rpt_total: Optional[float]
    # Check 5: Cross-Footing Audit
    reported_total: float
    computed_sum: float
    # Period length for unrounded DSO precision (275=9M, 183=H1, 365=FY)
    period_days: float = 365.0
    # Labels & exact grounding citations
    cross_footing_label: str = "Total Assets"
    debt_label: str = "Total Debt"
    debt_decimals: int = 2
    rpt_decimals: int = 2
    divergence_decimals: int = 2
    debt_note_context: str = ""
    rpt_note_context: str = ""
    followup_context: Dict[str, Any] = field(default_factory=dict)
    citations_excel: Dict[str, List[ExcelCitation]] = field(default_factory=dict)
    citations_pdf: Dict[str, List[PdfCitation]] = field(default_factory=dict)
    suggested_questions: List[str] = field(default_factory=list)


def check_cash_conversion(
    *,
    ocf: float,
    pat: float,
    excel_citations: List[ExcelCitation],
    pdf_citations: List[PdfCitation],
) -> ForensicCheckCard:
    """Compute OCF / PAT cash conversion ratio deterministically."""
    t = config.FORENSIC_THRESHOLDS["cash_conversion"]
    pass_min = t["pass_min_ratio"]
    watch_min = t["watch_min_ratio"]

    ratio = ocf / pat
    if ratio >= pass_min:
        status: CheckStatus = "pass"
        verdict_note = "Cash flow robustly backs reported net profit."
    elif ratio >= watch_min:
        status = "watch"
        verdict_note = "Operating cash trails reported net profit; monitor working capital drag."
    else:
        status = "red_flag"
        verdict_note = "Severe earnings-to-cash gap indicating paper-profit risk."

    headline = f"{ratio:.2f}x"
    python_code = (
        f"ocf = {ocf}\n"
        f"pat = {pat}\n"
        "ocf_pat_ratio = ocf / pat\n"
        f"verdict = 'PASS' if ocf_pat_ratio >= {pass_min:.2f} else "
        f"('WATCH' if ocf_pat_ratio >= {watch_min:.2f} else 'RED_FLAG')\n"
        "print(f'OCF/PAT = {ocf_pat_ratio:.4f} ({ocf_pat_ratio:.2f}x) -> {verdict}')"
    )
    python_stdout = (
        f"[CHECK 1: CASH CONVERSION]\n"
        f"OCF = {_fmt_inr(ocf)} | PAT = {_fmt_inr(pat)}\n"
        f"OCF/PAT Ratio = {ratio:.4f} ({headline})\n"
        f"Threshold: Pass >= {pass_min:.2f}x | Watch {watch_min:.2f}x to <{pass_min:.2f}x | Red Flag < {watch_min:.2f}x\n"
        f"VERDICT: {status.upper()}"
    )

    return ForensicCheckCard(
        check_id="cash_conversion",
        title="Cash Conversion",
        status=status,
        headline_metric=headline,
        summary=f"OCF of {_fmt_inr(ocf)} vs PAT of {_fmt_inr(pat)} yields an OCF/PAT ratio of {headline}. {verdict_note}",
        threshold_rule=f"Pass >= {pass_min:.2f}x | Watch {watch_min:.2f}x to <{pass_min:.2f}x | Red Flag < {watch_min:.2f}x",
        key_metrics=[
            MetricPair(label="OCF / PAT", value=headline),
            MetricPair(label="OCF", value=_fmt_inr(ocf)),
            MetricPair(label="PAT", value=_fmt_inr(pat)),
            MetricPair(label="OCF - PAT", value=_fmt_inr(ocf - pat)),
        ],
        proof=ProofDetail(
            python_code=python_code,
            python_stdout=python_stdout,
            excel_citations=excel_citations,
            pdf_citations=pdf_citations,
            methodology="Computes Operating Cash Flow divided by Net Profit After Tax (OCF / PAT) in deterministic Python.",
        ),
    )


def check_receivables_divergence(
    *,
    receivables: float,
    prev_receivables: float,
    revenue: float,
    prev_revenue: float,
    period_days: float = 365.0,
    divergence_decimals: int,
    excel_citations: List[ExcelCitation],
    pdf_citations: List[PdfCitation],
) -> ForensicCheckCard:
    """Compute Receivables YoY% - Revenue YoY% and unrounded DSO delta deterministically."""
    t = config.FORENSIC_THRESHOLDS["receivables_divergence"]
    pass_max = t["pass_max_pts"]
    watch_max = t["watch_max_pts"]

    rec_yoy = ((receivables - prev_receivables) / prev_receivables) * 100.0
    rev_yoy = ((revenue - prev_revenue) / prev_revenue) * 100.0
    gap_pts = rec_yoy - rev_yoy

    # Full-precision unrounded DSO math — round to 2 decimals ONLY for display
    dso_current = (receivables / revenue) * period_days
    dso_prev = (prev_receivables / prev_revenue) * period_days
    dso_delta = dso_current - dso_prev

    if gap_pts <= pass_max:
        status: CheckStatus = "pass"
        verdict_note = "Receivables growth stays aligned with top-line revenue growth."
    elif gap_pts <= watch_max:
        status = "watch"
        verdict_note = "Receivables are outpacing revenue growth; review collection terms and aging."
    else:
        status = "red_flag"
        verdict_note = "Receivables materially outpace revenue, signaling potential channel stuffing or credit stress."

    gap_str = f"{gap_pts:+.{divergence_decimals}f} pts"
    dso_str = f"{dso_current:.2f} d ({dso_delta:+.2f} d)"
    python_code = (
        f"receivables, prev_receivables = {receivables}, {prev_receivables}\n"
        f"revenue, prev_revenue = {revenue}, {prev_revenue}\n"
        f"period_days = {period_days}\n"
        "rec_yoy_pct = (receivables - prev_receivables) / prev_receivables * 100\n"
        "rev_yoy_pct = (revenue - prev_revenue) / prev_revenue * 100\n"
        "divergence_pts = rec_yoy_pct - rev_yoy_pct\n"
        "dso_curr = (receivables / revenue) * period_days\n"
        "dso_prev = (prev_receivables / prev_revenue) * period_days\n"
        "dso_delta = dso_curr - dso_prev  # unrounded floats, formatted at display\n"
        f"verdict = 'PASS' if divergence_pts <= {pass_max:.1f} else "
        f"('WATCH' if divergence_pts <= {watch_max:.1f} else 'RED_FLAG')\n"
        "print(f'Rec YoY={rec_yoy_pct:+.2f}%, Rev YoY={rev_yoy_pct:+.2f}%, Gap={divergence_pts:+.2f} pts, DSO={dso_curr:.2f}d ({dso_delta:+.2f}d) -> {verdict}')"
    )
    python_stdout = (
        f"[CHECK 2: RECEIVABLES DIVERGENCE]\n"
        f"Receivables: {_fmt_inr(prev_receivables)} -> {_fmt_inr(receivables)} ({rec_yoy:+.2f}% YoY)\n"
        f"Revenue:     {_fmt_inr(prev_revenue)} -> {_fmt_inr(revenue)} ({rev_yoy:+.2f}% YoY)\n"
        f"Divergence (Rec YoY% - Rev YoY%) = {gap_pts:+.4f} pts ({gap_str})\n"
        f"DSO ({int(period_days)}d basis, unrounded): {dso_prev:.6f}d -> {dso_current:.6f}d | Delta = {dso_delta:+.6f}d (display: {dso_current:.2f} d, {dso_delta:+.2f} d)\n"
        f"Threshold: Pass <= +{pass_max:.1f} pts | Watch > +{pass_max:.1f} to <= +{watch_max:.1f} pts | Red Flag > +{watch_max:.1f} pts\n"
        f"VERDICT: {status.upper()}"
    )

    return ForensicCheckCard(
        check_id="receivables_divergence",
        title="Receivables Divergence",
        status=status,
        headline_metric=gap_str,
        summary=f"Trade receivables grew {rec_yoy:+.2f}% YoY vs revenue growth of {rev_yoy:+.2f}% YoY ({gap_str}); DSO moved from {dso_prev:.2f} d to {dso_current:.2f} d ({dso_delta:+.2f} d). {verdict_note}",
        threshold_rule=f"Pass <= +{pass_max:.1f} pts | Watch > +{pass_max:.1f} to <= +{watch_max:.1f} pts | Red Flag > +{watch_max:.1f} pts",
        key_metrics=[
            MetricPair(label="Growth Gap", value=gap_str),
            MetricPair(label="Rec YoY", value=f"{rec_yoy:+.2f}%"),
            MetricPair(label="Rev YoY", value=f"{rev_yoy:+.2f}%"),
            MetricPair(label="DSO (YoY Δ)", value=dso_str),
        ],
        proof=ProofDetail(
            python_code=python_code,
            python_stdout=python_stdout,
            excel_citations=excel_citations,
            pdf_citations=pdf_citations,
            methodology="Subtracts Revenue YoY% from Trade Receivables YoY% to detect disproportionate credit expansion.",
        ),
    )


def check_debt_reconciliation(
    *,
    bs_debt: Optional[float],
    footnote_debt: Optional[float],
    debt_label: str,
    debt_decimals: int,
    missing_context: str,
    excel_citations: List[ExcelCitation],
    pdf_citations: List[PdfCitation],
) -> ForensicCheckCard:
    """Reconcile footnote debt/leases against Balance Sheet debt; return `needs_source` if absent."""
    t = config.FORENSIC_THRESHOLDS["footnote_reconciliation"]
    pass_max = t["pass_max_gap_pct"]
    watch_max = t["watch_max_gap_pct"]

    if footnote_debt is None or bs_debt is None:
        reason = missing_context or "Required debt reconciliation footnote is not disclosed in this interim filing."
        python_code = (
            f"bs_debt = {bs_debt!r}\n"
            f"footnote_debt = {footnote_debt!r}\n"
            "if bs_debt is None or footnote_debt is None:\n"
            "    verdict = 'NEEDS_SOURCE'\n"
            "    print('Missing source disclosure — refusing to default to 0.')\n"
        )
        python_stdout = (
            "[CHECK 3: FOOTNOTE-TO-TABLE DEBT RECONCILIATION]\n"
            f"BS Debt: {bs_debt if bs_debt is not None else 'NOT PROVIDED'} | "
            f"Footnote Debt: {footnote_debt if footnote_debt is not None else 'NOT DISCLOSED IN FILING'}\n"
            f"Reason: {reason}\n"
            "VERDICT: NEEDS_SOURCE"
        )
        return ForensicCheckCard(
            check_id="footnote_reconciliation",
            title="Footnote-to-Table Reconciliation",
            status="needs_source",
            headline_metric="Needs source",
            summary=f"{reason} Verdict intentionally marked Needs source rather than assuming zero variance.",
            threshold_rule=f"Pass <= {pass_max:.2f}% | Watch > {pass_max:.2f}% to <= {watch_max:.2f}% | Red Flag > {watch_max:.2f}% | Missing = Needs source",
            key_metrics=[
                MetricPair(label="BS Debt", value=_fmt_inr(bs_debt) if bs_debt is not None else "Needs source"),
                MetricPair(label="Footnote Debt", value="Needs source"),
                MetricPair(label="Variance %", value="N/A"),
                MetricPair(label="Disclosure", value="Absent"),
            ],
            proof=ProofDetail(
                python_code=python_code,
                python_stdout=python_stdout,
                excel_citations=excel_citations,
                pdf_citations=pdf_citations,
                methodology="Compares footnote debt/lease disclosure against Balance Sheet line items; marks missing disclosures as needs_source.",
            ),
        )

    abs_gap = abs(footnote_debt - bs_debt)
    if bs_debt == 0:
        gap_pct = 0.0 if abs_gap < _FLOAT_EPS else 100.0
    else:
        gap_pct = (abs_gap / bs_debt) * 100.0

    if gap_pct <= pass_max + _FLOAT_EPS:
        status: CheckStatus = "pass"
        verdict_note = f"{debt_label} reconciles cleanly between footnote and Balance Sheet."
    elif gap_pct <= watch_max + _FLOAT_EPS:
        status = "watch"
        verdict_note = "Modest variance between footnote disclosure and Balance Sheet debt requires monitoring."
    else:
        status = "red_flag"
        verdict_note = "Material off-balance-sheet debt or lease gap omitted from the Balance Sheet."

    headline = _fmt_pct(gap_pct, debt_decimals)
    python_code = (
        f"bs_debt = {bs_debt}\n"
        f"footnote_debt = {footnote_debt}\n"
        "abs_gap = abs(footnote_debt - bs_debt)\n"
        "gap_pct = (abs_gap / bs_debt * 100) if bs_debt != 0 else (0.0 if abs_gap == 0 else 100.0)\n"
        f"verdict = 'PASS' if gap_pct <= {pass_max:.2f} else "
        f"('WATCH' if gap_pct <= {watch_max:.2f} else 'RED_FLAG')\n"
        "print(f'Abs gap={abs_gap:.2f} Cr, Gap %={gap_pct:.4f}% -> {verdict}')"
    )
    python_stdout = (
        "[CHECK 3: FOOTNOTE-TO-TABLE DEBT RECONCILIATION]\n"
        f"Component: {debt_label}\n"
        f"BS Debt = {_fmt_inr(bs_debt)} | Footnote Debt = {_fmt_inr(footnote_debt)}\n"
        f"Absolute Gap = {_fmt_inr(abs_gap)} | Relative Gap = {gap_pct:.4f}% ({headline})\n"
        f"Threshold: Pass <= {pass_max:.2f}% | Watch > {pass_max:.2f}% to <= {watch_max:.2f}% | Red Flag > {watch_max:.2f}%\n"
        f"VERDICT: {status.upper()}"
    )

    return ForensicCheckCard(
        check_id="footnote_reconciliation",
        title="Footnote-to-Table Reconciliation",
        status=status,
        headline_metric=headline,
        summary=f"{debt_label}: Footnote {_fmt_inr(footnote_debt)} vs Balance Sheet {_fmt_inr(bs_debt)} ({_fmt_inr(abs_gap)} / {headline} variance). {verdict_note}",
        threshold_rule=f"Pass <= {pass_max:.2f}% | Watch > {pass_max:.2f}% to <= {watch_max:.2f}% | Red Flag > {watch_max:.2f}%",
        key_metrics=[
            MetricPair(label="Variance %", value=headline),
            MetricPair(label="BS Amount", value=_fmt_inr(bs_debt)),
            MetricPair(label="Footnote", value=_fmt_inr(footnote_debt)),
            MetricPair(label="Abs Gap", value=_fmt_inr(abs_gap)),
        ],
        proof=ProofDetail(
            python_code=python_code,
            python_stdout=python_stdout,
            excel_citations=excel_citations,
            pdf_citations=pdf_citations,
            methodology="Computes |Footnote Debt - Balance Sheet Debt| / Balance Sheet Debt × 100 in deterministic Python.",
        ),
    )


def check_related_party_exposure(
    *,
    rpt_total: Optional[float],
    revenue: float,
    rpt_decimals: int,
    missing_context: str,
    excel_citations: List[ExcelCitation],
    pdf_citations: List[PdfCitation],
) -> ForensicCheckCard:
    """Compute related-party transactions as % of revenue; return `needs_source` if absent."""
    t = config.FORENSIC_THRESHOLDS["related_party_exposure"]
    pass_max = t["pass_max_pct"]
    watch_max = t["watch_max_pct"]

    if rpt_total is None:
        reason = missing_context or "Related-party transaction total is not disclosed in this interim filing."
        python_code = (
            "rpt_total = None\n"
            f"revenue = {revenue}\n"
            "if rpt_total is None:\n"
            "    verdict = 'NEEDS_SOURCE'\n"
            "    print('Missing Ind AS 24 RPT disclosure — refusing to default to 0.')\n"
        )
        python_stdout = (
            "[CHECK 4: RELATED-PARTY EXPOSURE]\n"
            f"RPT Total: NOT DISCLOSED IN FILING | Revenue: {_fmt_inr(revenue)}\n"
            f"Reason: {reason}\n"
            "VERDICT: NEEDS_SOURCE"
        )
        return ForensicCheckCard(
            check_id="related_party_exposure",
            title="Related-Party Exposure",
            status="needs_source",
            headline_metric="Needs source",
            summary=f"{reason} Verdict intentionally marked Needs source rather than assuming 0% exposure.",
            threshold_rule=f"Pass <= {pass_max:.1f}% | Watch > {pass_max:.1f}% to <= {watch_max:.1f}% | Red Flag > {watch_max:.1f}% | Missing = Needs source",
            key_metrics=[
                MetricPair(label="RPT / Revenue", value="Needs source"),
                MetricPair(label="RPT Total", value="Needs source"),
                MetricPair(label="Revenue", value=_fmt_inr(revenue)),
                MetricPair(label="Disclosure", value="Absent"),
            ],
            proof=ProofDetail(
                python_code=python_code,
                python_stdout=python_stdout,
                excel_citations=excel_citations,
                pdf_citations=pdf_citations,
                methodology="Divides disclosed related-party total by Revenue × 100; marks absent disclosures as needs_source.",
            ),
        )

    pct_rev = (rpt_total / revenue) * 100.0
    if pct_rev <= pass_max + _FLOAT_EPS:
        status: CheckStatus = "pass"
        verdict_note = "Related-party exposure remains well within prudent concentration limits."
    elif pct_rev <= watch_max + _FLOAT_EPS:
        status = "watch"
        verdict_note = "Elevated related-party share warrants arm's-length pricing scrutiny."
    else:
        status = "red_flag"
        verdict_note = "High promoter/related-party concentration creates governance and revenue-quality risk."

    headline = _fmt_pct(pct_rev, rpt_decimals)
    python_code = (
        f"rpt_total = {rpt_total}\n"
        f"revenue = {revenue}\n"
        "rpt_pct_rev = (rpt_total / revenue) * 100\n"
        f"verdict = 'PASS' if rpt_pct_rev <= {pass_max:.1f} else "
        f"('WATCH' if rpt_pct_rev <= {watch_max:.1f} else 'RED_FLAG')\n"
        "print(f'RPT / Revenue = {rpt_pct_rev:.4f}% -> {verdict}')"
    )
    python_stdout = (
        "[CHECK 4: RELATED-PARTY EXPOSURE]\n"
        f"Related-Party Total = {_fmt_inr(rpt_total)} | Revenue = {_fmt_inr(revenue)}\n"
        f"RPT / Revenue = {pct_rev:.4f}% ({headline})\n"
        f"Threshold: Pass <= {pass_max:.1f}% | Watch > {pass_max:.1f}% to <= {watch_max:.1f}% | Red Flag > {watch_max:.1f}%\n"
        f"VERDICT: {status.upper()}"
    )

    return ForensicCheckCard(
        check_id="related_party_exposure",
        title="Related-Party Exposure",
        status=status,
        headline_metric=headline,
        summary=f"Disclosed related-party amount of {_fmt_inr(rpt_total)} equals {headline} of {_fmt_inr(revenue)} revenue. {verdict_note}",
        threshold_rule=f"Pass <= {pass_max:.1f}% | Watch > {pass_max:.1f}% to <= {watch_max:.1f}% | Red Flag > {watch_max:.1f}%",
        key_metrics=[
            MetricPair(label="RPT / Revenue", value=headline),
            MetricPair(label="RPT Total", value=_fmt_inr(rpt_total)),
            MetricPair(label="Revenue", value=_fmt_inr(revenue)),
            MetricPair(label="Limit (Pass)", value=f"<= {pass_max:.0f}%"),
        ],
        proof=ProofDetail(
            python_code=python_code,
            python_stdout=python_stdout,
            excel_citations=excel_citations,
            pdf_citations=pdf_citations,
            methodology="Computes disclosed Ind AS 24 related-party amount as a percentage of period Revenue.",
        ),
    )


def check_cross_footing(
    *,
    reported_total: float,
    computed_sum: float,
    label: str,
    excel_citations: List[ExcelCitation],
    pdf_citations: List[PdfCitation],
) -> ForensicCheckCard:
    """Programmatically verify exact equality between reported total and computed sum."""
    gap = abs(reported_total - computed_sum)
    if gap <= _FLOAT_EPS:
        status: CheckStatus = "pass"
        headline = "₹0 Cr gap"
        verdict_note = f"{label} foots exactly to the sum of its underlying line items."
    else:
        status = "red_flag"
        gap_fmt = f"{int(round(gap)):,}" if abs(gap - round(gap)) < 1e-6 else f"{gap:,.2f}"
        headline = f"₹{gap_fmt} Cr gap"
        verdict_note = f"{label} fails exact cross-footing by {headline}."

    python_code = (
        f"reported_total = {reported_total}\n"
        f"computed_sum = {computed_sum}\n"
        "gap = abs(reported_total - computed_sum)\n"
        "verdict = 'PASS' if gap == 0 else 'RED_FLAG'\n"
        "print(f'Reported={reported_total:,.2f}, Computed={computed_sum:,.2f}, Gap={gap:,.2f} -> {verdict}')"
    )
    python_stdout = (
        "[CHECK 5: CROSS-FOOTING AUDIT]\n"
        f"Target: {label}\n"
        f"Reported Total = {_fmt_inr(reported_total)} | Computed Sum = {_fmt_inr(computed_sum)}\n"
        f"Absolute Gap = {headline}\n"
        "Threshold: Pass == 0 | Red Flag > 0\n"
        f"VERDICT: {status.upper()}"
    )

    return ForensicCheckCard(
        check_id="cross_footing_audit",
        title="Cross-Footing Audit",
        status=status,
        headline_metric=headline,
        summary=f"{label}: reported {_fmt_inr(reported_total)} vs computed sum {_fmt_inr(computed_sum)} ({headline}). {verdict_note}",
        threshold_rule="Pass == ₹0 Cr gap | Red Flag > ₹0 Cr gap",
        key_metrics=[
            MetricPair(label="Footing Gap", value=headline),
            MetricPair(label="Reported", value=_fmt_inr(reported_total)),
            MetricPair(label="Computed Sum", value=_fmt_inr(computed_sum)),
            MetricPair(label="Tolerance", value="Exact (0)"),
        ],
        proof=ProofDetail(
            python_code=python_code,
            python_stdout=python_stdout,
            excel_citations=excel_citations,
            pdf_citations=pdf_citations,
            methodology="Deterministically compares reported total cell against exact sum of its underlying components.",
        ),
    )


# Registry of verified deterministic inputs for all 3 primary + 2 secondary packets
VERIFIED_PACKETS: Dict[str, VerifiedPacketInputs] = {
    "infosys_9m_fy26": VerifiedPacketInputs(
        sample_id="infosys_9m_fy26",
        company_name="Infosys Limited",
        fiscal_period="9M FY26 (vs 9M FY25 / Dec-24)",
        currency_unit="₹ Crore",
        ocf=25438.0,
        pat=20939.0,
        revenue=132248.0,
        prev_revenue=122064.0,
        receivables=36131.0,
        prev_receivables=33358.0,
        bs_debt=8796.0,
        footnote_debt=8796.0,
        rpt_total=104.0,
        reported_total=143384.0,
        computed_sum=143384.0,
        period_days=275.0,
        cross_footing_label="Total Assets",
        debt_label="Ind AS 116 Lease Liabilities (Borrowings ₹0 Cr)",
        debt_decimals=2,
        rpt_decimals=2,
        divergence_decimals=2,
        followup_context={
            "borrowings": 0,
            "bs_lease_liabilities": 8796,
            "footnote_lease_liabilities": 8796,
            "total_equity": 91850,
            "reported_debt_to_equity": 0.0,
            "lease_adjusted_debt_to_equity": round(8796 / 91850, 4),
            "note": "Consolidated Ind AS 9M FY26 interim packet; zero financial borrowings; lease liabilities ₹8,796 Cr fully on Balance Sheet.",
        },
        citations_excel={
            "cash_conversion": [
                ExcelCitation(sheet="CashFlow", cell="C7", coordinate="CashFlow!C7", label="Net Cash from Operating Activities (9M FY26)", value="25,438", formula="=SUM(C5:C6)"),
                ExcelCitation(sheet="PnL", cell="C9", coordinate="PnL!C9", label="Profit for the Period / PAT (9M FY26)", value="20,939", formula="=C7-C8"),
            ],
            "receivables_divergence": [
                ExcelCitation(sheet="BalanceSheet", cell="C10", coordinate="BalanceSheet!C10", label="Trade Receivables (Dec-25)", value="36,131"),
                ExcelCitation(sheet="BalanceSheet", cell="B10", coordinate="BalanceSheet!B10", label="Trade Receivables (Dec-24)", value="33,358"),
                ExcelCitation(sheet="PnL", cell="C5", coordinate="PnL!C5", label="Revenue from Operations (9M FY26)", value="132,248"),
                ExcelCitation(sheet="PnL", cell="B5", coordinate="PnL!B5", label="Revenue from Operations (9M FY25)", value="122,064"),
            ],
            "footnote_reconciliation": [
                ExcelCitation(sheet="BalanceSheet", cell="C18", coordinate="BalanceSheet!C18", label="Borrowings (9M FY26)", value="0"),
                ExcelCitation(sheet="BalanceSheet", cell="C19", coordinate="BalanceSheet!C19", label="Lease Liabilities (Ind AS 116)", value="8,796"),
            ],
            "related_party_exposure": [
                ExcelCitation(sheet="Schedules", cell="C6", coordinate="Schedules!C6", label="KMP Compensation (Ind AS 24)", value="104"),
                ExcelCitation(sheet="PnL", cell="C5", coordinate="PnL!C5", label="Revenue from Operations (9M FY26)", value="132,248"),
            ],
            "cross_footing_audit": [
                ExcelCitation(sheet="BalanceSheet", cell="C13", coordinate="BalanceSheet!C13", label="Total Assets (9M FY26)", value="143,384", formula="=C8+C12"),
            ],
        },
        citations_pdf={
            "cash_conversion": [
                PdfCitation(page=2, section="Condensed Consolidated Cash Flow Statement", quote="Net cash generated from operating activities for the nine months ended December 31, 2025 stood at ₹25,438 Cr against consolidated PAT of ₹20,939 Cr (1.21x cash conversion)."),
            ],
            "receivables_divergence": [
                PdfCitation(page=2, section="Working Capital Commentary", quote="Trade receivables stood at ₹36,131 Cr as of December 2025 compared to ₹33,358 Cr as of December 2024 (+8.31% YoY), tracking revenue growth of +8.34% YoY (₹1,32,248 Cr vs ₹1,22,064 Cr)."),
            ],
            "footnote_reconciliation": [
                PdfCitation(page=3, section="Note 2.11 — Borrowings & Ind AS 116 Leases", quote="Total borrowings remained Nil (₹0 Cr). Total Ind AS 116 lease liabilities of ₹8,796 Cr disclosed in Note 2.11 match the Balance Sheet carrying amount of ₹8,796 Cr exactly (0.00% variance)."),
            ],
            "related_party_exposure": [
                PdfCitation(page=4, section="Note 2.21 — Related-Party Disclosures (Ind AS 24)", quote="Compensation paid to Key Management Personnel during 9M FY26 totaled ₹104 Cr, representing 0.08% of consolidated revenue of ₹1,32,248 Cr."),
            ],
            "cross_footing_audit": [
                PdfCitation(page=1, section="Condensed Consolidated Balance Sheet", quote="Total Assets as at December 31, 2025 aggregated ₹1,43,384 Cr, reconciling exactly with the sum of underlying non-current and current asset lines (₹0 Cr gap)."),
            ],
        },
        suggested_questions=list(config.SAMPLE_PACKETS["infosys_9m_fy26"]["suggested_questions"]),
    ),
    "reliance_h1_fy27": VerifiedPacketInputs(
        sample_id="reliance_h1_fy27",
        company_name="Reliance Industries Limited",
        fiscal_period="H1 FY27 (vs H1 FY26 / Sep-25)",
        currency_unit="₹ Crore",
        ocf=93055.0,
        pat=52746.0,
        revenue=644711.0,
        prev_revenue=507558.0,
        receivables=59564.0,
        prev_receivables=44903.0,
        bs_debt=340000.0,
        footnote_debt=None,  # Not disclosed in quarterly/interim filing
        rpt_total=None,      # Not disclosed in quarterly/interim filing
        reported_total=2275033.0,
        computed_sum=2275033.0,
        period_days=183.0,
        cross_footing_label="Balance Sheet Total Assets",
        debt_decimals=2,
        rpt_decimals=2,
        divergence_decimals=2,
        debt_note_context="Full annual debt & off-balance-sheet footnote schedule is not included in the interim H1 FY27 filing.",
        rpt_note_context="Full Ind AS 24 related-party transaction total is not reported in the interim H1 FY27 filing.",
        followup_context={
            "total_equity": 1000000,
            "on_bs_borrowings": 340000,
            "ind_as_116_lease_liabilities": 18000,
            "debt_to_equity_excl_leases": 0.340,
            "debt_to_equity_incl_leases": 0.358,
            "total_assets": 2275033,
            "note": (
                "BalanceSheet!C18 reports Borrowings = ₹3,40,000 Cr; BalanceSheet!C19 reports Ind AS 116 "
                "Lease Liabilities = ₹18,000 Cr (referenced in Note 7); BalanceSheet!C16 reports Total Equity "
                "= ₹10,00,000 Cr. Excluding leases D/E = 340,000 / 1,000,000 = 0.340x; including leases "
                "D/E = (340,000 + 18,000) / 1,000,000 = 0.358x."
            ),
        },
        citations_excel={
            "cash_conversion": [
                ExcelCitation(sheet="CashFlow", cell="C7", coordinate="CashFlow!C7", label="Operating Cash Flow (H1 FY27)", value="93,055", formula="=SUM(C5:C6)"),
                ExcelCitation(sheet="PnL", cell="C9", coordinate="PnL!C9", label="Profit After Tax (H1 FY27)", value="52,746", formula="=C7-C8"),
            ],
            "receivables_divergence": [
                ExcelCitation(sheet="BalanceSheet", cell="C10", coordinate="BalanceSheet!C10", label="Trade Receivables (Sep-26)", value="59,564"),
                ExcelCitation(sheet="BalanceSheet", cell="B10", coordinate="BalanceSheet!B10", label="Trade Receivables (Sep-25)", value="44,903"),
                ExcelCitation(sheet="PnL", cell="C5", coordinate="PnL!C5", label="Revenue from Operations (H1 FY27)", value="644,711"),
                ExcelCitation(sheet="PnL", cell="B5", coordinate="PnL!B5", label="Revenue from Operations (H1 FY26)", value="507,558"),
            ],
            "footnote_reconciliation": [
                ExcelCitation(sheet="BalanceSheet", cell="C18", coordinate="BalanceSheet!C18", label="On-BS Borrowings (H1 FY27)", value="340,000"),
                ExcelCitation(sheet="BalanceSheet", cell="C19", coordinate="BalanceSheet!C19", label="Ind AS 116 Lease Liabilities", value="18,000"),
            ],
            "related_party_exposure": [
                ExcelCitation(sheet="PnL", cell="C5", coordinate="PnL!C5", label="Revenue from Operations (H1 FY27)", value="644,711"),
            ],
            "cross_footing_audit": [
                ExcelCitation(sheet="BalanceSheet", cell="C13", coordinate="BalanceSheet!C13", label="Total Assets (H1 FY27)", value="2,275,033", formula="=C8+C12"),
            ],
        },
        citations_pdf={
            "cash_conversion": [
                PdfCitation(page=2, section="Consolidated Cash Flow Highlights (H1 FY27)", quote="Operating cash flow reached ₹93,055 Cr during H1 FY27 against consolidated PAT of ₹52,746 Cr, reflecting a 1.76x cash conversion ratio."),
            ],
            "receivables_divergence": [
                PdfCitation(page=2, section="Working Capital & Revenue Summary", quote="Trade receivables stood at ₹59,564 Cr (Sep-2025: ₹44,903 Cr, +32.65% YoY) while Revenue from Operations rose to ₹6,44,711 Cr (H1 FY26: ₹5,07,558 Cr, +27.02% YoY), a +5.63 pts divergence."),
            ],
            "footnote_reconciliation": [
                PdfCitation(page=3, section="Note 7 — Borrowings, Leases & Interim Disclosure Scope", quote="On-balance-sheet borrowings stand at ₹3,40,000 Cr and Ind AS 116 lease liabilities stand at ₹18,000 Cr against Total Equity of ₹10,00,000 Cr (D/E 0.340x excl. leases; 0.358x incl. leases). A complete annual debt & off-balance-sheet guarantee footnote table is not included in this interim quarterly filing."),
            ],
            "related_party_exposure": [
                PdfCitation(page=4, section="Note 9 — Interim Disclosure Exclusions", quote="Full Ind AS 24 related-party transaction totals are published only in the audited Annual Report and are not included in this interim H1 filing."),
            ],
            "cross_footing_audit": [
                PdfCitation(page=1, section="Consolidated Balance Sheet", quote="Total Assets as at H1 FY27 equaled ₹22,75,033 Cr, footing exactly to the sum of underlying Balance Sheet asset categories (₹0 Cr gap)."),
            ],
        },
        suggested_questions=list(config.SAMPLE_PACKETS["reliance_h1_fy27"]["suggested_questions"]),
    ),
    "sample_planted_error": VerifiedPacketInputs(
        sample_id="sample_planted_error",
        company_name="Meridian Industrial Demo Ltd",
        fiscal_period="FY26 (vs FY25)",
        currency_unit="₹ Crore",
        ocf=550.0,
        pat=1000.0,
        revenue=11000.0,
        prev_revenue=10000.0,
        receivables=2720.0,
        prev_receivables=2000.0,
        bs_debt=2400.0,
        footnote_debt=2425.0,
        rpt_total=660.0,
        reported_total=15250.0,
        computed_sum=15000.0,
        cross_footing_label="Total Assets",
        debt_label="Total Debt (On-BS vs Note 14)",
        debt_decimals=3,
        rpt_decimals=1,
        divergence_decimals=1,
        followup_context={
            "total_equity": 7500,
            "bs_debt": 2400,
            "footnote_debt": 2425,
            "planted_error_cr": 250,
            "reported_total_assets": 15250,
            "computed_total_assets": 15000,
        },
        citations_excel={
            "cash_conversion": [
                ExcelCitation(sheet="CashFlow", cell="C7", coordinate="CashFlow!C7", label="Operating Cash Flow (FY26)", value="550", formula="=SUM(C5:C6)"),
                ExcelCitation(sheet="PnL", cell="C9", coordinate="PnL!C9", label="Profit After Tax (FY26)", value="1,000", formula="=C7-C8"),
            ],
            "receivables_divergence": [
                ExcelCitation(sheet="BalanceSheet", cell="C10", coordinate="BalanceSheet!C10", label="Trade Receivables (FY26)", value="2,720"),
                ExcelCitation(sheet="BalanceSheet", cell="B10", coordinate="BalanceSheet!B10", label="Trade Receivables (FY25)", value="2,000"),
                ExcelCitation(sheet="PnL", cell="C5", coordinate="PnL!C5", label="Revenue from Operations (FY26)", value="11,000"),
                ExcelCitation(sheet="PnL", cell="B5", coordinate="PnL!B5", label="Revenue from Operations (FY25)", value="10,000"),
            ],
            "footnote_reconciliation": [
                ExcelCitation(sheet="BalanceSheet", cell="C18", coordinate="BalanceSheet!C18", label="Balance Sheet Debt (FY26)", value="2,400"),
            ],
            "related_party_exposure": [
                ExcelCitation(sheet="Schedules", cell="C6", coordinate="Schedules!C6", label="Related-Party Transactions Total", value="660"),
                ExcelCitation(sheet="PnL", cell="C5", coordinate="PnL!C5", label="Revenue from Operations (FY26)", value="11,000"),
            ],
            "cross_footing_audit": [
                ExcelCitation(sheet="BalanceSheet", cell="C13", coordinate="BalanceSheet!C13", label="Total Assets (Hardcoded Planted Error)", value="15,250"),
                ExcelCitation(sheet="BalanceSheet", cell="C8", coordinate="BalanceSheet!C8", label="Total Non-Current Assets", value="9,500", formula="=SUM(C5:C7)"),
                ExcelCitation(sheet="BalanceSheet", cell="C12", coordinate="BalanceSheet!C12", label="Total Current Assets", value="5,500", formula="=SUM(C10:C11)"),
            ],
        },
        citations_pdf={
            "cash_conversion": [
                PdfCitation(page=2, section="Cash Flow Highlights", quote="Operating cash flow of ₹550 Cr lagged net profit after tax of ₹1,000 Cr in FY26, producing a 0.55x cash conversion ratio."),
            ],
            "receivables_divergence": [
                PdfCitation(page=2, section="Receivables Aging Note", quote="Trade receivables rose +36.0% YoY from ₹2,000 Cr to ₹2,720 Cr while revenue increased +10.0% YoY from ₹10,000 Cr to ₹11,000 Cr (+26.0 pts divergence)."),
            ],
            "footnote_reconciliation": [
                PdfCitation(page=3, section="Note 14 — Debt Reconciliation", quote="Total debt including ancillary lease commitments disclosed in Note 14 amounts to ₹2,425 Cr versus ₹2,400 Cr reported on the Balance Sheet (₹25 Cr / 1.042% variance)."),
            ],
            "related_party_exposure": [
                PdfCitation(page=4, section="Note 18 — Related-Party Transactions", quote="Total related-party transactions for FY26 amounted to ₹660 Cr, or 6.0% of revenue (₹11,000 Cr)."),
            ],
            "cross_footing_audit": [
                PdfCitation(page=1, section="Balance Sheet (Reported Summary)", quote="Reported Total Assets printed as ₹15,250 Cr vs underlying component sum of ₹15,000 Cr (Non-Current Assets ₹9,500 Cr + Current Assets ₹5,500 Cr), a ₹250 Cr gap."),
            ],
        },
        suggested_questions=list(config.SAMPLE_PACKETS["sample_planted_error"]["suggested_questions"]),
    ),
    "apexnova_fy26": VerifiedPacketInputs(
        sample_id="apexnova_fy26",
        company_name="ApexNova Industrials Ltd",
        fiscal_period="FY26 (vs FY25)",
        currency_unit="₹ Crore",
        ocf=198.0,
        pat=315.0,
        revenue=2394.0,
        prev_revenue=2100.0,
        receivables=632.0,
        prev_receivables=400.0,
        bs_debt=475.0,
        footnote_debt=660.0,
        rpt_total=464.4,
        reported_total=610.0,
        computed_sum=674.0,
        cross_footing_label="Operating Expenses (Schedules!C11)",
        debt_label="Total Economic Debt (On-BS + Note 14 Off-BS)",
        debt_decimals=2,
        rpt_decimals=2,
        divergence_decimals=2,
        followup_context={
            "total_equity": 1245.0,
            "lt_borrowings": 340.0,
            "st_borrowings": 135.0,
            "off_bs_leases": 125.0,
            "off_bs_spv": 60.0,
            "omitted_misc_legal": 64.0,
        },
        citations_excel={
            "cash_conversion": [
                ExcelCitation(sheet="CashFlow", cell="C9", coordinate="CashFlow!C9", label="Operating Cash Flow (FY26)", value="198.0", formula="=SUM(C5:C8)"),
                ExcelCitation(sheet="PnL", cell="C16", coordinate="PnL!C16", label="Net Profit After Tax / PAT (FY26)", value="315.0", formula="=C14-C15"),
            ],
            "receivables_divergence": [
                ExcelCitation(sheet="BalanceSheet", cell="C11", coordinate="BalanceSheet!C11", label="Trade Receivables (FY26)", value="632.0"),
                ExcelCitation(sheet="BalanceSheet", cell="B11", coordinate="BalanceSheet!B11", label="Trade Receivables (FY25)", value="400.0"),
                ExcelCitation(sheet="PnL", cell="C5", coordinate="PnL!C5", label="Revenue from Operations (FY26)", value="2,394.0"),
                ExcelCitation(sheet="PnL", cell="B5", coordinate="PnL!B5", label="Revenue from Operations (FY25)", value="2,100.0"),
            ],
            "footnote_reconciliation": [
                ExcelCitation(sheet="BalanceSheet", cell="C20", coordinate="BalanceSheet!C20", label="Long-Term Borrowings (FY26)", value="340.0"),
                ExcelCitation(sheet="BalanceSheet", cell="C21", coordinate="BalanceSheet!C21", label="Short-Term Borrowings (FY26)", value="135.0"),
                ExcelCitation(sheet="BalanceSheet", cell="C19", coordinate="BalanceSheet!C19", label="Total Equity (FY26)", value="1,245.0", formula="=SUM(C17:C18)"),
            ],
            "related_party_exposure": [
                ExcelCitation(sheet="Schedules", cell="C15", coordinate="Schedules!C15", label="ApexNova Promoter Holdings", value="342.0"),
                ExcelCitation(sheet="Schedules", cell="C16", coordinate="Schedules!C16", label="NovaTech Allied Ventures", value="122.4"),
                ExcelCitation(sheet="Schedules", cell="C17", coordinate="Schedules!C17", label="Total Related-Party Sales", value="464.4", formula="=SUM(C15:C16)"),
            ],
            "cross_footing_audit": [
                ExcelCitation(sheet="Schedules", cell="C11", coordinate="Schedules!C11", label="Total Operating Expenses (FY26)", value="610.0", formula="=SUM(C5:C9)"),
                ExcelCitation(sheet="Schedules", cell="C10", coordinate="Schedules!C10", label="Misc & Legal Expenses [OMITTED]", value="64.0"),
            ],
        },
        citations_pdf={
            "cash_conversion": [
                PdfCitation(page=2, section="Operating Cash Flow Divergence", quote="The resulting OCF/PAT cash conversion ratio dropped from 0.90x in FY25 to 0.63x in FY26."),
            ],
            "receivables_divergence": [
                PdfCitation(page=2, section="Receivables & Days Sales Outstanding (DSO)", quote="Closing Trade Receivables surged by 58.0% YoY to ₹632.0 Cr (FY25: ₹400.0 Cr), substantially outpacing the 14.0% growth in Revenue from Operations."),
            ],
            "footnote_reconciliation": [
                PdfCitation(page=3, section="Note 14 — Borrowings, Leases & Off-Balance-Sheet Obligations", quote="The Company carries ₹185.0 Cr of off-balance-sheet obligations: (a) ₹125.0 Cr of Ind AS 116 lease obligations, and (b) ₹60.0 Cr of corporate-guaranteed SPV debt."),
            ],
            "related_party_exposure": [
                PdfCitation(page=4, section="Note 18 — Related-Party Transactions (Ind AS 24)", quote="Total related-party sales during FY26 aggregated ₹464.4 Cr (FY25: ₹242.0 Cr), representing 19.4% of total Revenue from Operations (₹2,394.0 Cr)."),
            ],
            "cross_footing_audit": [
                PdfCitation(page=2, section="Operating Expense Note", quote="Miscellaneous & Legal Expenses (₹64.0 Cr in FY26 vs ₹30.0 Cr in FY25, elevated due to ongoing arbitration retainers and regulatory advisory fees)."),
            ],
        },
        suggested_questions=list(config.SAMPLE_PACKETS["apexnova_fy26"]["suggested_questions"]),
    ),
    "veritas_fy26": VerifiedPacketInputs(
        sample_id="veritas_fy26",
        company_name="Veritas Precision Systems Ltd",
        fiscal_period="FY26 (vs FY25)",
        currency_unit="₹ Crore",
        ocf=272.6,
        pat=250.8,
        revenue=2016.0,
        prev_revenue=1800.0,
        receivables=319.0,
        prev_receivables=290.0,
        bs_debt=290.0,
        footnote_debt=290.0,
        rpt_total=38.3,
        reported_total=2015.0,
        computed_sum=2015.0,
        cross_footing_label="Total Assets",
        debt_label="Total Debt incl. Ind AS 116 Leases",
        debt_decimals=2,
        rpt_decimals=2,
        divergence_decimals=2,
        followup_context={
            "total_equity": 1180.8,
            "lt_borrowings": 195.0,
            "lease_liabilities": 45.0,
            "st_borrowings": 50.0,
            "capex": -135.0,
        },
        citations_excel={
            "cash_conversion": [
                ExcelCitation(sheet="CashFlow", cell="C9", coordinate="CashFlow!C9", label="Operating Cash Flow (FY26)", value="272.6", formula="=SUM(C5:C8)"),
                ExcelCitation(sheet="PnL", cell="C16", coordinate="PnL!C16", label="Net Profit After Tax / PAT (FY26)", value="250.8", formula="=C14-C15"),
            ],
            "receivables_divergence": [
                ExcelCitation(sheet="BalanceSheet", cell="C11", coordinate="BalanceSheet!C11", label="Trade Receivables (FY26)", value="319.0"),
                ExcelCitation(sheet="BalanceSheet", cell="B11", coordinate="BalanceSheet!B11", label="Trade Receivables (FY25)", value="290.0"),
                ExcelCitation(sheet="PnL", cell="C5", coordinate="PnL!C5", label="Revenue from Operations (FY26)", value="2,016.0"),
                ExcelCitation(sheet="PnL", cell="B5", coordinate="PnL!B5", label="Revenue from Operations (FY25)", value="1,800.0"),
            ],
            "footnote_reconciliation": [
                ExcelCitation(sheet="BalanceSheet", cell="C20", coordinate="BalanceSheet!C20", label="Long-Term Borrowings (FY26)", value="195.0"),
                ExcelCitation(sheet="BalanceSheet", cell="C21", coordinate="BalanceSheet!C21", label="Lease Liabilities Ind AS 116 (FY26)", value="45.0"),
                ExcelCitation(sheet="BalanceSheet", cell="C22", coordinate="BalanceSheet!C22", label="Short-Term Borrowings (FY26)", value="50.0"),
            ],
            "related_party_exposure": [
                ExcelCitation(sheet="Schedules", cell="C16", coordinate="Schedules!C16", label="Total Related-Party Sales", value="38.3", formula="=SUM(C14:C15)"),
            ],
            "cross_footing_audit": [
                ExcelCitation(sheet="BalanceSheet", cell="C15", coordinate="BalanceSheet!C15", label="Total Assets (FY26)", value="2,015.0", formula="=C8+C14"),
            ],
        },
        citations_pdf={
            "cash_conversion": [
                PdfCitation(page=2, section="Working Capital & Cash Flow", quote="Operating Cash Flow of ₹272.6 Cr exceeded reported PAT of ₹250.8 Cr (1.09x ratio)."),
            ],
            "receivables_divergence": [
                PdfCitation(page=2, section="Receivables Discipline", quote="Trade Receivables growth at 10.0% YoY (₹290.0 Cr to ₹319.0 Cr), trailing Revenue growth of 12.0%."),
            ],
            "footnote_reconciliation": [
                PdfCitation(page=3, section="Note 14 — Borrowings & Ind AS 116 Lease Liabilities", quote="Total economic debt equals ₹290.0 Cr with ZERO off-balance-sheet debt or SPV borrowings outstanding."),
            ],
            "related_party_exposure": [
                PdfCitation(page=4, section="Note 18 — Related-Party Transactions", quote="Total related-party sales during FY26 aggregated ₹38.3 Cr (1.9% of total Revenue from Operations)."),
            ],
            "cross_footing_audit": [
                PdfCitation(page=2, section="Operating Expense Reconciliation", quote="All five operating expense line items foot cleanly to ₹480.0 Cr (FY25) and ₹538.0 Cr (FY26)."),
            ],
        },
        suggested_questions=list(config.SAMPLE_PACKETS["veritas_fy26"]["suggested_questions"]),
    ),
}


@log_function_call
def run_verified_packet_checks(sample_id: str) -> AuditReportPayload:
    """Execute all 5 forensic checks purely in Python for a verified filing packet."""
    if sample_id not in VERIFIED_PACKETS:
        raise KeyError(f"Unknown verified packet sample_id: {sample_id}")

    pkt = VERIFIED_PACKETS[sample_id]
    checks = [
        check_cash_conversion(
            ocf=pkt.ocf,
            pat=pkt.pat,
            excel_citations=pkt.citations_excel.get("cash_conversion", []),
            pdf_citations=pkt.citations_pdf.get("cash_conversion", []),
        ),
        check_receivables_divergence(
            receivables=pkt.receivables,
            prev_receivables=pkt.prev_receivables,
            revenue=pkt.revenue,
            prev_revenue=pkt.prev_revenue,
            period_days=pkt.period_days,
            divergence_decimals=pkt.divergence_decimals,
            excel_citations=pkt.citations_excel.get("receivables_divergence", []),
            pdf_citations=pkt.citations_pdf.get("receivables_divergence", []),
        ),
        check_debt_reconciliation(
            bs_debt=pkt.bs_debt,
            footnote_debt=pkt.footnote_debt,
            debt_label=pkt.debt_label,
            debt_decimals=pkt.debt_decimals,
            missing_context=pkt.debt_note_context,
            excel_citations=pkt.citations_excel.get("footnote_reconciliation", []),
            pdf_citations=pkt.citations_pdf.get("footnote_reconciliation", []),
        ),
        check_related_party_exposure(
            rpt_total=pkt.rpt_total,
            revenue=pkt.revenue,
            rpt_decimals=pkt.rpt_decimals,
            missing_context=pkt.rpt_note_context,
            excel_citations=pkt.citations_excel.get("related_party_exposure", []),
            pdf_citations=pkt.citations_pdf.get("related_party_exposure", []),
        ),
        check_cross_footing(
            reported_total=pkt.reported_total,
            computed_sum=pkt.computed_sum,
            label=pkt.cross_footing_label,
            excel_citations=pkt.citations_excel.get("cross_footing_audit", []),
            pdf_citations=pkt.citations_pdf.get("cross_footing_audit", []),
        ),
    ]

    pass_count = sum(1 for c in checks if c.status == "pass")
    watch_count = sum(1 for c in checks if c.status == "watch")
    red_flag_count = sum(1 for c in checks if c.status == "red_flag")
    needs_source_count = sum(1 for c in checks if c.status == "needs_source")

    if red_flag_count > 0:
        overall: CheckStatus = "red_flag"
    elif watch_count > 0:
        overall = "watch"
    elif needs_source_count > 0:
        overall = "needs_source"
    else:
        overall = "pass"

    # Deterministic Python-templated executive summary (100% reproducible across runs)
    metric_parts = [f"{c.title} {c.headline_metric}" for c in checks]
    headline = (
        f"{pkt.company_name} ({pkt.fiscal_period}): {pass_count} Pass, {watch_count} Watch, "
        f"{red_flag_count} Red Flag, {needs_source_count} Needs source. "
        + " · ".join(metric_parts)
        + "."
    )
    key_risks = [
        f"{c.title} [{c.status.replace('_', ' ').title()}]: {c.headline_metric}"
        for c in checks
        if c.status != "pass"
    ] or [
        f"All 5 deterministic checks passed for {pkt.company_name} with ₹0 Cr cross-footing gap."
    ]

    return AuditReportPayload(
        company_name=pkt.company_name,
        fiscal_period=pkt.fiscal_period,
        currency_unit=pkt.currency_unit,
        executive_summary=ExecutiveSummary(
            overall_verdict=overall,
            pass_count=pass_count,
            watch_count=watch_count,
            red_flag_count=red_flag_count,
            needs_source_count=needs_source_count,
            headline=headline,
            key_risks=key_risks,
        ),
        checks=checks,
        suggested_questions=list(pkt.suggested_questions),
    )


def build_followup_context_summary(sample_id: str, payload: AuditReportPayload) -> str:
    """Build a compact coordinate-grounded context prompt to seed stateful follow-ups."""
    pkt = VERIFIED_PACKETS[sample_id]
    lines = [
        f"COMPANY: {pkt.company_name} ({pkt.fiscal_period}, {pkt.currency_unit})",
        "LOCKED DETERMINISTIC CHECK RESULTS (computed by backend/checks.py):",
    ]
    for chk in payload.checks:
        xls_refs = ", ".join(c.coordinate + "=" + c.value for c in chk.proof.excel_citations)
        lines.append(
            f"- {chk.check_id}: status={chk.status}, headline={chk.headline_metric} | Excel: {xls_refs}"
        )
        for p_cit in chk.proof.pdf_citations:
            lines.append(f"  PDF [Page {p_cit.page} | {p_cit.section}]: {p_cit.quote}")

    if pkt.followup_context:
        lines.append("\nADDITIONAL FILING BALANCE SHEET CONTEXT FOR FOLLOW-UP MATH:")
        for key, val in pkt.followup_context.items():
            lines.append(f"- {key}: {val}")

    return "\n".join(lines)
