"""Unit and integration tests for AuditTrace AI backend modules.

Verifies deterministic Excel formula evaluation and cross-footing audit on both
generated sample packets (ApexNova anomalies vs Veritas clean control), PDF
page indexing and footnote extraction, Pydantic JSON schema generation,
Interactions API step extraction and 503 retry/fallback behavior (mocked),
and FastAPI REST/SSE endpoint contracts.
"""

from __future__ import annotations

import re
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
    _strip_markdown_artifacts,
    extract_interaction_artifacts,
)
from backend.logger import sanitize_for_logging
from backend.main import app
from backend.pdf_parser import normalize_currency_text, parse_pdf_report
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


def test_rupee_utf8_encoding_end_to_end() -> None:
    """₹ (U+20B9) must survive PDF generation -> extraction -> API UTF-8 JSON with zero n-artifacts."""
    # Verify normal words remain untouched by artifact repair while legacy artifacts normalize
    assert normalize_currency_text("Reported in 2026 on 31 March, Note 14: n250.8 and n 185 Crore") == (
        "Reported in 2026 on 31 March, Note 14: ₹250.8 and ₹ 185 Crore"
    )
    assert normalize_currency_text("Value `340,000 Cr") == "Value ₹340,000 Cr"

    for sid in config.SAMPLE_PACKETS:
        pdf_path = config.get_packet_dir(sid) / config.SAMPLE_PACKETS[sid]["pdf_filename"]
        parsed = parse_pdf_report(pdf_path)
        full_text = "\n".join(pg.text for pg in parsed.pages)
        assert "₹" in full_text, f"Missing literal Rupee symbol in {sid}"
        assert re.findall(r"(?:^|[\s(\[])n\d[\d,]*", full_text) == [], f"Found garbled n<digit> in {sid}"
        assert re.findall(r"(?:^|[\s(\[])n\s+(?:Crore|Cr\b)", full_text) == [], f"Found garbled n Crore in {sid}"

    # Verify API returns explicit charset=utf-8 and literal UTF-8 ₹ bytes (not \\u20b9)
    client = TestClient(app)
    res = client.get("/api/samples")
    assert res.status_code == 200
    assert "charset=utf-8" in res.headers["content-type"].lower()
    assert b"\xe2\x82\xb9" in res.content
    assert b"\\u20b9" not in res.content


def test_deterministic_two_run_apexnova_numbers_identical() -> None:
    """Two runs of apexnova_fy26 must produce 100% identical numbers and unrounded DSO precision."""
    run1 = run_verified_packet_checks("apexnova_fy26")
    run2 = run_verified_packet_checks("apexnova_fy26")

    assert run1.executive_summary.model_dump() == run2.executive_summary.model_dump()
    for c1, c2 in zip(run1.checks, run2.checks):
        assert c1.status == c2.status
        assert c1.headline_metric == c2.headline_metric
        assert [m.model_dump() for m in c1.key_metrics] == [m.model_dump() for m in c2.key_metrics]
        assert c1.proof.python_stdout == c2.proof.python_stdout

    # Verify unrounded DSO delta precision for ApexNova FY26 (365-day basis)
    rec_check = next(c for c in run1.checks if c.check_id == "receivables_divergence")
    expected_curr = (632.0 / 2394.0) * 365.0
    expected_prev = (400.0 / 2100.0) * 365.0
    expected_delta = expected_curr - expected_prev
    assert f"{expected_curr:.2f} d ({expected_delta:+.2f} d)" in rec_check.summary or (
        f"{expected_curr:.2f} d ({expected_delta:+.2f} d)"
        == next(m.value for m in rec_check.key_metrics if "DSO" in m.label)
    )


def test_strip_markdown_artifacts() -> None:
    """Scrubber must eliminate bold, pipe tables, headings, backticks, and code fences."""
    dirty = (
        "### Heading\n"
        "**Debt-to-Equity** moved to `0.358x`.\n"
        "| Metric | Value |\n"
        "| --- | --- |\n"
        "| D/E | 0.358x |\n"
        "```python\nprint(1)\n```\n"
        "Clean conclusion."
    )
    clean = _strip_markdown_artifacts(dirty)
    for forbidden in ("**", "__", "|", "```", "`", "###"):
        assert forbidden not in clean
    assert "Debt-to-Equity moved to 0.358x." in clean
    assert "Clean conclusion." in clean


def test_workbook_slice_endpoint() -> None:
    """Read-only /api/workbook-slice must return exact formula/value context around cited cells."""
    client = TestClient(app)

    r_apex = client.get(
        "/api/workbook-slice",
        params={"sample_id": "apexnova_fy26", "sheet": "Schedules", "cell": "C11", "radius": 2},
    )
    assert r_apex.status_code == 200
    data = r_apex.json()
    assert data["sheet"] == "Schedules"
    assert data["focus_cell"] == "C11"
    flat_cells = {c["coordinate"]: c for row in data["rows"] for c in row["cells"]}
    assert "Schedules!C11" in flat_cells
    assert flat_cells["Schedules!C11"]["formula"] == "=SUM(C5:C9)"
    assert flat_cells["Schedules!C11"]["display"] == "610"

    r_err = client.get(
        "/api/workbook-slice",
        params={"sample_id": "sample_planted_error", "sheet": "BalanceSheet", "cell": "C13"},
    )
    assert r_err.status_code == 200
    err_cells = {c["coordinate"]: c for row in r_err.json()["rows"] for c in row["cells"]}
    assert err_cells["BalanceSheet!C13"]["display"] == "15,250"

    r_missing = client.get(
        "/api/workbook-slice",
        params={"sample_id": "apexnova_fy26", "sheet": "NoSuchSheet", "cell": "C11"},
    )
    assert r_missing.status_code == 404


def test_api_key_sanitization_strips_whitespace_and_quotes(monkeypatch: pytest.MonkeyPatch) -> None:
    """API keys must strip whitespace and accidental surrounding single or double quotes."""
    monkeypatch.setenv("GEMINI_API_KEY", '  "AIzaPrimaryTestKey123" \n')
    monkeypatch.setenv("GEMINI_API_KEY_FALLBACK", "  'AIzaFallbackTestKey456'  ")
    assert config.get_gemini_api_key() == "AIzaPrimaryTestKey123"
    assert config.get_gemini_api_key_fallback() == "AIzaFallbackTestKey456"
    assert config.has_gemini_api_key() is True

    monkeypatch.setenv("GEMINI_API_KEY", "your_gemini_api_key_here")
    monkeypatch.setenv("GEMINI_API_KEY_FALLBACK", ' "  " ')
    assert config.has_gemini_api_key() is False


def test_api_key_failover_on_auth_and_rate_limit_errors() -> None:
    """400 API_KEY_INVALID, 401, 403, and 429 must switch to fallback client; schema 400 must not."""
    class FakeKeyError(Exception):
        def __init__(self, status_code: int, message: str) -> None:
            super().__init__(message)
            self.status_code = status_code

    for code, msg in (
        (400, "Error code: 400 - API_KEY_INVALID: API key not valid."),
        (401, "401 Unauthorized"),
        (403, "403 Forbidden"),
        (429, "429 Resource Exhausted"),
    ):
        call_log: List[str] = []

        def make_client(tag: str, fail_exc: Exception | None = None) -> Any:
            class FakeInteractions:
                def create(self, **kwargs: Any) -> Any:
                    call_log.append(tag)
                    if fail_exc is not None:
                        raise fail_exc
                    return SimpleNamespace(
                        id=f"inter_{tag}",
                        output_text="ok",
                        steps=[],
                        usage=None,
                    )

            return SimpleNamespace(interactions=FakeInteractions())

        primary = make_client("primary", FakeKeyError(code, msg))
        fallback_calls = 0

        def make_fallback() -> Any:
            nonlocal fallback_calls
            fallback_calls += 1
            return make_client("fallback")

        interaction, _ = _create_interaction_with_retry(
            client=primary,
            stage="unit_test_key_failover",
            model="gemini-4-hydrogen",
            fallback_model=None,
            thinking_level="low",
            input_prompt="test",
            system_instruction="sys",
            max_retries=2,
            base_backoff=0.0,
            sleep_fn=lambda _: None,
            fallback_client_factory=make_fallback,
        )
        assert interaction.id == "inter_fallback"
        assert fallback_calls == 1
        assert call_log == ["primary", "fallback"]

    # Non-key 400 schema error must raise directly without triggering fallback key
    schema_fallback_called = False

    def make_schema_fallback() -> Any:
        nonlocal schema_fallback_called
        schema_fallback_called = True
        return SimpleNamespace()

    primary_schema_err = SimpleNamespace(
        interactions=SimpleNamespace(
            create=lambda **_: (_ for _ in ()).throw(
                FakeKeyError(400, "Invalid JSON schema field")
            )
        )
    )
    with pytest.raises(FakeKeyError):
        _create_interaction_with_retry(
            client=primary_schema_err,
            stage="unit_test_no_failover",
            model="gemini-4-hydrogen",
            fallback_model=None,
            thinking_level="low",
            input_prompt="test",
            system_instruction="sys",
            max_retries=2,
            base_backoff=0.0,
            sleep_fn=lambda _: None,
            fallback_client_factory=make_schema_fallback,
        )
    assert schema_fallback_called is False
