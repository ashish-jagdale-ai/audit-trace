"""Unit and integration tests for AuditTrace AI backend modules.

Verifies deterministic Excel formula evaluation and cross-footing audit on both
generated sample packets (ApexNova anomalies vs Veritas clean control), PDF
page indexing and footnote extraction, Pydantic JSON schema generation,
Interactions API step extraction and 503 retry/fallback behavior (mocked),
and FastAPI REST/SSE endpoint contracts.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any, List

import pytest
from fastapi.testclient import TestClient

from backend import config
from backend.checks import run_verified_packet_checks
from backend.excel_parser import parse_excel_workbook
from backend.gemini_agent import (
    _create_interaction_with_retry,
    _parse_followup_citations,
    extract_interaction_artifacts,
)
from backend.logger import sanitize_for_logging
from backend.main import app
from backend.pdf_parser import parse_pdf_report
from backend.schemas import AuditReportPayload
from backend.scripts.generate_samples import generate_all_samples


@pytest.fixture(scope="session", autouse=True)
def ensure_sample_packets() -> None:
    """Ensure both sample PDF/XLSX packets exist before tests run."""
    generate_all_samples()


def test_apexnova_excel_parser_catches_cross_footing_and_balances() -> None:
    """ApexNova must balance on BS and flag exact -64.00 Cr variance at Schedules!C11."""
    xlsx = config.SAMPLES_DIR / config.SAMPLE_PACKETS["apexnova_fy26"]["xlsx_filename"]
    wb = parse_excel_workbook(xlsx)

    assert wb.sheet_names == ["PnL", "BalanceSheet", "CashFlow", "Schedules"]
    # Verify formula-evaluated PnL and CashFlow metrics
    assert wb.cell_index["PnL!B16"].value == pytest.approx(250.0)
    assert wb.cell_index["PnL!C16"].value == pytest.approx(315.0)
    assert wb.cell_index["CashFlow!B9"].value == pytest.approx(225.0)
    assert wb.cell_index["CashFlow!C9"].value == pytest.approx(198.0)

    # Verify Balance Sheet balances exactly for both years
    assert wb.cell_index["BalanceSheet!B15"].value == pytest.approx(2150.0)
    assert wb.cell_index["BalanceSheet!B25"].value == pytest.approx(2150.0)
    assert wb.cell_index["BalanceSheet!C15"].value == pytest.approx(2560.0)
    assert wb.cell_index["BalanceSheet!C25"].value == pytest.approx(2560.0)

    # Verify intentional cross-footing defect at Schedules!C11
    cf = wb.cross_footing
    assert cf.passed is False
    assert len(cf.discrepancies) == 1
    d = cf.discrepancies[0]
    assert d.coordinate == "Schedules!C11"
    assert d.formula == "=SUM(C5:C9)"
    assert d.reported_value == pytest.approx(610.0)
    assert d.expected_value == pytest.approx(674.0)
    assert d.variance == pytest.approx(-64.0)
    assert "Schedules!C10" in d.omitted_cells


def test_veritas_excel_parser_clean_control_zero_discrepancies() -> None:
    """Veritas control workbook must balance and produce zero cross-footing errors."""
    xlsx = config.SAMPLES_DIR / config.SAMPLE_PACKETS["veritas_fy26"]["xlsx_filename"]
    wb = parse_excel_workbook(xlsx)

    assert wb.sheet_names == ["PnL", "BalanceSheet", "CashFlow", "Schedules"]
    assert wb.cell_index["PnL!B16"].value == pytest.approx(220.0)
    assert wb.cell_index["PnL!C16"].value == pytest.approx(250.8)
    assert wb.cell_index["CashFlow!B9"].value == pytest.approx(235.0)
    assert wb.cell_index["CashFlow!C9"].value == pytest.approx(272.6)
    assert wb.cell_index["BalanceSheet!B15"].value == pytest.approx(1780.0)
    assert wb.cell_index["BalanceSheet!B26"].value == pytest.approx(1780.0)
    assert wb.cell_index["BalanceSheet!C15"].value == pytest.approx(2015.0)
    assert wb.cell_index["BalanceSheet!C26"].value == pytest.approx(2015.0)

    # Cash tie-out: FY25 cash 220 + net change 65.6 = FY26 cash 285.6
    assert (
        wb.cell_index["BalanceSheet!B12"].value + wb.cell_index["CashFlow!C16"].value
        == pytest.approx(wb.cell_index["BalanceSheet!C12"].value)
    )

    assert wb.cross_footing.passed is True
    assert wb.cross_footing.discrepancies == []
    assert wb.cross_footing.checked_totals >= 10


def test_pdf_parsers_extract_pages_and_disclosures() -> None:
    """Both PDFs must contain 4 pages with [Page N] markers and Note 14/18 hits."""
    for sample_id in ("apexnova_fy26", "veritas_fy26"):
        pdf_path = config.SAMPLES_DIR / config.SAMPLE_PACKETS[sample_id]["pdf_filename"]
        parsed = parse_pdf_report(pdf_path)
        assert parsed.page_count == 4
        assert "[Page 3]" in parsed.prompt_context
        assert "[Page 4]" in parsed.prompt_context
        categories = {hit.category for hit in parsed.disclosure_hits}
        assert "debt_and_leases" in categories
        assert "related_party" in categories


def test_audit_report_payload_json_schema() -> None:
    """Structured output Pydantic schema must serialize cleanly."""
    schema = AuditReportPayload.model_json_schema()
    assert schema["type"] == "object"
    assert "checks" in schema["properties"]
    assert "executive_summary" in schema["properties"]


def test_logger_sanitizer_redacts_secrets_and_base64() -> None:
    """Sanitizer must redact secrets/base64 while preserving numeric token counts."""
    fake_b64 = "A" * 240
    sanitized = sanitize_for_logging(
        {
            "api_key": "secret-123",
            "access_token": "tok-xyz",
            "total_tokens": 420,
            "data": fake_b64,
            "normal": "hello",
        }
    )
    assert "secret-123" not in str(sanitized)
    assert "tok-xyz" not in str(sanitized)
    assert sanitized["total_tokens"] == 420
    assert fake_b64 not in str(sanitized)
    assert sanitized["normal"] == "hello"


def test_extract_interaction_artifacts_steps() -> None:
    """Verify extraction of thought, code_execution_call/result, and model_output steps."""
    fake_interaction = SimpleNamespace(
        id="inter_abc123",
        output_text="OCF/PAT ratio is 0.63x (Red Flag).",
        usage=SimpleNamespace(total_tokens=420, total_input_tokens=300, total_output_tokens=120),
        steps=[
            SimpleNamespace(
                type="thought",
                summary=[SimpleNamespace(type="text", text="Checking OCF vs PAT YoY growth.")],
            ),
            SimpleNamespace(
                type="code_execution_call",
                arguments=SimpleNamespace(code="print(round(198/315, 2))"),
            ),
            SimpleNamespace(
                type="code_execution_result",
                result="0.63\n",
            ),
            SimpleNamespace(
                type="model_output",
                content=[SimpleNamespace(type="text", text="OCF/PAT ratio is 0.63x (Red Flag).")],
            ),
        ],
    )
    artifacts = extract_interaction_artifacts(fake_interaction, model_used="gemini-4-neon")
    assert artifacts.interaction_id == "inter_abc123"
    assert artifacts.thought_summaries == ["Checking OCF vs PAT YoY growth."]
    assert artifacts.code_blocks == ["print(round(198/315, 2))"]
    assert artifacts.code_outputs == ["0.63"]
    assert artifacts.usage["total_tokens"] == 420


def test_retry_and_fallback_on_503() -> None:
    """Verify exponential backoff retries on 503 and fallback to FALLBACK_MODEL."""
    calls: List[str] = []
    sleeps: List[float] = []

    class FakeTransientError(Exception):
        status_code = 503

    class FakeInteractions:
        def create(self, **kwargs: Any) -> Any:
            calls.append(kwargs["model"])
            # Fail all attempts on primary model, succeed on fallback
            if kwargs["model"] == "gemini-4-neon":
                raise FakeTransientError("503 Service Unavailable")
            return SimpleNamespace(
                id="inter_fallback_ok",
                output_text="fallback succeeded",
                steps=[],
                usage=None,
            )

    fake_client = SimpleNamespace(interactions=FakeInteractions())
    interaction, used_model = _create_interaction_with_retry(
        client=fake_client,
        stage="unit_test_retry",
        model="gemini-4-neon",
        fallback_model="gemini-helium",
        thinking_level="high",
        input_prompt="test",
        system_instruction="sys",
        max_retries=2,
        base_backoff=0.01,
        sleep_fn=sleeps.append,
    )
    assert used_model == "gemini-helium"
    assert interaction.id == "inter_fallback_ok"
    assert calls == ["gemini-4-neon", "gemini-4-neon", "gemini-helium"]
    assert len(sleeps) == 1


def test_parse_followup_citations_strips_json_block() -> None:
    """Trailing fenced JSON citations block must be parsed and stripped from prose."""
    raw = (
        "Adjusted Debt-to-Equity is 0.53x (up from 0.38x).\n\n"
        "```json\n"
        "{\n"
        '  "excel_citations": [{"sheet": "BalanceSheet", "cell": "C20", "coordinate": "BalanceSheet!C20", "label": "LT Debt", "value": "340.0", "formula": null}],\n'
        '  "pdf_citations": [{"page": 3, "section": "Note 14", "quote": "₹185.0 Cr of off-balance-sheet obligations"}]\n'
        "}\n"
        "```"
    )
    prose, xls, pdf = _parse_followup_citations(raw)
    assert prose == "Adjusted Debt-to-Equity is 0.53x (up from 0.38x)."
    assert len(xls) == 1 and xls[0].coordinate == "BalanceSheet!C20"
    assert len(pdf) == 1 and pdf[0].page == 3


def test_fastapi_endpoints() -> None:
    """Verify /api/health, /api/samples, downloads, and /api/audit/stream validation."""
    client = TestClient(app)

    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    health = r_health.json()
    assert health["status"] == "ok"
    assert health["models"]["planner"] == config.PLANNER_MODEL
    assert health["models"]["formatter"] == config.FORMATTER_MODEL

    r_samples = client.get("/api/samples")
    assert r_samples.status_code == 200
    samples = r_samples.json()
    assert len(samples) == 5
    assert sum(1 for s in samples if s["tier"] == "primary") == 3
    assert sum(1 for s in samples if s["tier"] == "secondary") == 2
    assert all(s["files_ready"] is True for s in samples)

    # Verify all 3 primary packet PDFs & XLSXs are downloadable
    for sid in ("infosys_9m_fy26", "reliance_h1_fy27", "sample_planted_error"):
        rp = client.get(f"/api/samples/{sid}/pdf")
        rx = client.get(f"/api/samples/{sid}/xlsx")
        assert rp.status_code == 200 and rp.headers["content-type"] == "application/pdf"
        assert rx.status_code == 200 and "spreadsheetml" in rx.headers["content-type"]

    r_pdf = client.get("/api/samples/apexnova_fy26/pdf")
    assert r_pdf.status_code == 200
    assert r_pdf.headers["content-type"] == "application/pdf"
    assert len(r_pdf.content) > 1000

    r_xlsx = client.get("/api/samples/apexnova_fy26/xlsx")
    assert r_xlsx.status_code == 200
    assert "spreadsheetml" in r_xlsx.headers["content-type"]
    assert len(r_xlsx.content) > 1000

    r_bad = client.post("/api/audit/stream", data={})
    assert r_bad.status_code == 400


def test_verified_packet_infosys_9m_fy26() -> None:
    """Infosys 9M FY26 must reproduce exact numbers and 5/5 Pass."""
    res = run_verified_packet_checks("infosys_9m_fy26")
    by_id = {c.check_id: c for c in res.checks}

    assert by_id["cash_conversion"].status == "pass"
    assert by_id["cash_conversion"].headline_metric == "1.21x"

    assert by_id["receivables_divergence"].status == "pass"
    assert by_id["receivables_divergence"].headline_metric == "-0.03 pts"

    assert by_id["footnote_reconciliation"].status == "pass"
    assert by_id["footnote_reconciliation"].headline_metric == "0.00%"

    assert by_id["related_party_exposure"].status == "pass"
    assert by_id["related_party_exposure"].headline_metric == "0.08%"

    assert by_id["cross_footing_audit"].status == "pass"
    assert by_id["cross_footing_audit"].headline_metric == "₹0 Cr gap"

    assert res.executive_summary.pass_count == 5
    assert res.executive_summary.watch_count == 0
    assert res.executive_summary.red_flag_count == 0
    assert res.executive_summary.needs_source_count == 0
    assert res.executive_summary.overall_verdict == "pass"

    # Confirm Excel workbook also foots cleanly with zero discrepancies
    wb = parse_excel_workbook(config.DATA_DIR / config.SAMPLE_PACKETS["infosys_9m_fy26"]["xlsx_filename"])
    assert wb.cell_index["BalanceSheet!C13"].value == pytest.approx(143384.0)
    assert wb.cell_index["BalanceSheet!C22"].value == pytest.approx(143384.0)
    assert wb.cross_footing.passed is True


def test_verified_packet_reliance_h1_fy27() -> None:
    """Reliance H1 FY27 must produce 3 Pass and 2 honest Needs source verdicts."""
    res = run_verified_packet_checks("reliance_h1_fy27")
    by_id = {c.check_id: c for c in res.checks}

    assert by_id["cash_conversion"].status == "pass"
    assert by_id["cash_conversion"].headline_metric == "1.76x"

    assert by_id["receivables_divergence"].status == "pass"
    assert by_id["receivables_divergence"].headline_metric == "+5.63 pts"

    # Missing disclosures MUST return needs_source, NEVER default to 0 / pass
    assert by_id["footnote_reconciliation"].status == "needs_source"
    assert by_id["footnote_reconciliation"].headline_metric == "Needs source"

    assert by_id["related_party_exposure"].status == "needs_source"
    assert by_id["related_party_exposure"].headline_metric == "Needs source"

    assert by_id["cross_footing_audit"].status == "pass"
    assert by_id["cross_footing_audit"].headline_metric == "₹0 Cr gap"

    assert res.executive_summary.pass_count == 3
    assert res.executive_summary.watch_count == 0
    assert res.executive_summary.red_flag_count == 0
    assert res.executive_summary.needs_source_count == 2
    assert res.executive_summary.overall_verdict == "needs_source"

    wb = parse_excel_workbook(config.DATA_DIR / config.SAMPLE_PACKETS["reliance_h1_fy27"]["xlsx_filename"])
    assert wb.cell_index["BalanceSheet!C13"].value == pytest.approx(2275033.0)
    assert wb.cell_index["BalanceSheet!C22"].value == pytest.approx(2275033.0)
    assert wb.cross_footing.passed is True


def test_verified_packet_sample_planted_error() -> None:
    """Sample packet must produce 1 Pass, 3 Watch, and 1 Red Flag (₹250 Cr gap)."""
    res = run_verified_packet_checks("sample_planted_error")
    by_id = {c.check_id: c for c in res.checks}

    assert by_id["cash_conversion"].status == "watch"
    assert by_id["cash_conversion"].headline_metric == "0.55x"

    assert by_id["receivables_divergence"].status == "watch"
    assert by_id["receivables_divergence"].headline_metric == "+26.0 pts"

    assert by_id["footnote_reconciliation"].status == "watch"
    assert by_id["footnote_reconciliation"].headline_metric == "1.042%"

    assert by_id["related_party_exposure"].status == "pass"
    assert by_id["related_party_exposure"].headline_metric == "6.0%"

    assert by_id["cross_footing_audit"].status == "red_flag"
    assert by_id["cross_footing_audit"].headline_metric == "₹250 Cr gap"

    assert res.executive_summary.pass_count == 1
    assert res.executive_summary.watch_count == 3
    assert res.executive_summary.red_flag_count == 1
    assert res.executive_summary.needs_source_count == 0
    assert res.executive_summary.overall_verdict == "red_flag"

    # Verify underlying Excel workbook matches reported vs computed gap
    wb = parse_excel_workbook(config.DATA_DIR / config.SAMPLE_PACKETS["sample_planted_error"]["xlsx_filename"])
    assert wb.cell_index["BalanceSheet!C13"].value == pytest.approx(15250.0)
    assert wb.cell_index["BalanceSheet!C8"].value + wb.cell_index["BalanceSheet!C12"].value == pytest.approx(15000.0)
    assert wb.cell_index["BalanceSheet!C13"].value - (
        wb.cell_index["BalanceSheet!C8"].value + wb.cell_index["BalanceSheet!C12"].value
    ) == pytest.approx(250.0)
