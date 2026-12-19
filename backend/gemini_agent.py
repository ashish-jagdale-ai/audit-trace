"""Google GenAI Interactions API agent for AuditTrace AI.

Implements the three-stage Neuro-Symbolic verification pipeline using the
official `google-genai` SDK (`client.interactions.create`) exclusively:

- Stage 1 (`PLANNER_MODEL`, `thinking_level="high"`, `code_execution`, `store=True`):
  Plans all 5 forensic checks against cell-indexed Excel data and page-indexed
  PDF footnotes, executes deterministic Python inside Gemini's sandbox, and
  records exact `Sheet!Cell` references and verbatim `[Page N]` quotes.
- Stage 2 (`FORMATTER_MODEL`, `thinking_level="low"`, strict JSON `response_format`):
  Converts Stage 1's verified execution outputs and deterministic cross-footing
  results into the validated `AuditReportPayload` Pydantic schema.
- Stage 3 (`FOLLOWUP_MODEL`, `previous_interaction_id`, `code_execution`, `store=True`):
  Answers stateful follow-up questions with fresh deterministic Python math and
  citations without re-uploading files.

Includes exponential backoff retry logic for transient 429/503/5xx errors,
graceful fallback to `config.FALLBACK_MODEL`, and full INFO telemetry logging.
"""

from __future__ import annotations

import json
import random
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

from google import genai

from backend import config
from backend.checks import build_followup_context_summary
from backend.excel_parser import CrossFootingAuditResult, ParsedWorkbook
from backend.logger import log_function_call, log_genai_interaction, logger
from backend.pdf_parser import ParsedPdf
from backend.schemas import (
    AuditReportPayload,
    ExcelCitation,
    FollowUpResponse,
    PdfCitation,
    SampleNarrativePayload,
)

_PLANNER_SYSTEM_INSTRUCTION = """You are AuditTrace AI, a senior forensic financial auditor specializing in Indian corporate filings (Ind AS / SEBI disclosures).

GOLDEN RULE: AI plans and maps claims; DETERMINISTIC PYTHON computes every number.
- You MUST use the `code_execution` tool to write and execute Python code for EVERY calculation, YoY growth %, ratio, DSO, variance, percentage of revenue, and subtotal reconciliation.
- NEVER estimate, round prematurely, or compute financial math in prose without running Python first.
- Always print clearly labeled results to stdout using sections:
  [CHECK 1: CASH CONVERSION]
  [CHECK 2: RECEIVABLES DIVERGENCE]
  [CHECK 3: FOOTNOTE RECONCILIATION]
  [CHECK 4: RELATED PARTY EXPOSURE]
  [CHECK 5: CROSS FOOTING AUDIT]
- Cite exact Excel cell coordinates (format: SheetName!CellRef, e.g., CashFlow!C7, Schedules!C11) and exact PDF page numbers (format: [Page N]) with VERBATIM supporting quotes.
- Respect the provided Pass / Watch / Red Flag thresholds strictly.
- If the filing is clean and reconciled across checks, report PASS honestly — NEVER fabricate anomalies."""

_FORMATTER_SYSTEM_INSTRUCTION = """You are AuditTrace AI's structured scorecard formatter.
Convert the verified Stage 1 forensic analysis, executed Python code/stdout, and deterministic Excel cross-footing audit into the exact JSON schema required.

Strict rules:
- Output ONLY valid JSON matching the requested schema (no markdown fences or extra prose).
- Preserve EVERY number, percentage, ratio, Excel cell coordinate (`Sheet!Cell`), formula, PDF page number, and verbatim quote EXACTLY as computed in Python stdout and Stage 1 evidence.
- NEVER invent, modify, or recalculate numbers.
- Populate all 5 checks with canonical `check_id` values:
  1. `cash_conversion`
  2. `receivables_divergence`
  3. `footnote_reconciliation`
  4. `related_party_exposure`
  5. `cross_footing_audit`
- For each check's `proof.python_code` and `proof.python_stdout`, include the relevant verified Python snippet and stdout lines.
- Ensure `executive_summary.pass_count`, `watch_count`, and `red_flag_count` match the statuses of the 5 checks exactly.
- Provide 3 crisp, filing-specific `suggested_questions` suitable for an analyst or judge drill-down."""

_FOLLOWUP_SYSTEM_INSTRUCTION = """You are AuditTrace AI continuing a stateful forensic audit session.

GOLDEN RULE: AI plans and maps claims; DETERMINISTIC PYTHON computes every number.
- For ANY numeric question, ratio recalculation, sensitivity test, or adjustment (e.g., adding off-balance-sheet leases to debt), you MUST execute fresh Python code via `code_execution` and print every step and final value clearly to stdout.
- Use exact values and cell coordinates from the filing already in session context.
- Present a concise, institutional-grade analytical answer referencing the exact computed numbers.
- At the VERY END of your response, append a fenced ```json block with citations in this exact shape:
```json
{
  "excel_citations": [
    {"sheet": "BalanceSheet", "cell": "C14", "coordinate": "BalanceSheet!C14", "label": "Long-Term Borrowings (FY26)", "value": "340.0", "formula": null}
  ],
  "pdf_citations": [
    {"page": 3, "section": "Note 14 — Leases & Off-Balance-Sheet Obligations", "quote": "verbatim quote from page 3"}
  ]
}
```
Only include citations actually supported by the filing."""

_CITATIONS_BLOCK_RE = re.compile(
    r"```(?:json)?\s*(\{[\s\S]*?\"excel_citations\"[\s\S]*?\})\s*```\s*$",
    flags=re.IGNORECASE,
)


@dataclass
class InteractionArtifacts:
    """Extracted structured artifacts from a single Gemini Interactions API response."""

    interaction_id: str
    model_used: str
    output_text: str
    thought_summaries: List[str] = field(default_factory=list)
    code_blocks: List[str] = field(default_factory=list)
    code_outputs: List[str] = field(default_factory=list)
    step_types: List[str] = field(default_factory=list)
    usage: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Stage1Result:
    """Output bundle returned by Stage 1 (Forensic Planner & Python Sandbox)."""

    interaction_id: str
    model_used: str
    artifacts: InteractionArtifacts


@dataclass
class Stage2Result:
    """Output bundle returned by Stage 2 (Structured Scorecard Formatter)."""

    model_used: str
    payload: AuditReportPayload


def _get_genai_client() -> genai.Client:
    """Instantiate the official google-genai Client using the configured API key."""
    api_key = config.get_gemini_api_key()
    if not api_key or api_key == "your_key_here":
        raise RuntimeError(
            "GEMINI_API_KEY is missing or still set to placeholder. "
            "Copy .env.example to .env and add your valid Gemini API key."
        )
    return genai.Client(api_key=api_key)


def _extract_status_code(exc: Exception) -> Optional[int]:
    """Best-effort extraction of an HTTP status code from google-genai/httpx exceptions."""
    for attr in ("status_code", "code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int):
            return val
        if isinstance(val, str) and val.isdigit():
            return int(val)
    response = getattr(exc, "response", None)
    if response is not None:
        code = getattr(response, "status_code", None)
        if isinstance(code, int):
            return code
    msg = str(exc)
    for code in config.RETRYABLE_STATUS_CODES:
        if f" {code} " in f" {msg} " or f"status={code}" in msg or f"({code})" in msg:
            return code
    return None


def _is_retryable_error(exc: Exception) -> bool:
    """Return True for transient server/rate-limit errors worth retrying with backoff."""
    status = _extract_status_code(exc)
    if status in config.RETRYABLE_STATUS_CODES:
        return True
    msg_lower = str(exc).lower()
    return any(
        hint in msg_lower
        for hint in (
            "503",
            "unavailable",
            "overloaded",
            "resource exhausted",
            "rate limit",
            "deadline exceeded",
            "temporarily unavailable",
            "connection reset",
        )
    )


def _extract_usage_dict(interaction: Any) -> Dict[str, Any]:
    """Safely extract token usage statistics from an Interaction object."""
    usage = getattr(interaction, "usage", None)
    if usage is None:
        return {}
    if isinstance(usage, dict):
        return usage
    result: Dict[str, Any] = {}
    for attr in (
        "total_tokens",
        "total_input_tokens",
        "total_output_tokens",
        "total_thought_tokens",
        "input_tokens",
        "output_tokens",
    ):
        val = getattr(usage, attr, None)
        if val is not None:
            result[attr] = val
    if not result and hasattr(usage, "model_dump"):
        try:
            result = usage.model_dump()
        except Exception:
            pass
    return result


def extract_interaction_artifacts(
    interaction: Any, model_used: str = ""
) -> InteractionArtifacts:
    """Extract thoughts, executed Python code, stdout results, and text from `interaction.steps`.

    Handles both typed SDK step objects and plain dictionary representations cleanly.
    """
    interaction_id = str(getattr(interaction, "id", "") or "")
    steps = getattr(interaction, "steps", None) or []

    thought_summaries: List[str] = []
    code_blocks: List[str] = []
    code_outputs: List[str] = []
    model_text_parts: List[str] = []
    step_types: List[str] = []

    for step in steps:
        if isinstance(step, dict):
            s_type = step.get("type", "")
            s_summary = step.get("summary")
            s_args = step.get("arguments")
            s_result = step.get("result")
            s_content = step.get("content")
        else:
            s_type = getattr(step, "type", "") or ""
            s_summary = getattr(step, "summary", None)
            s_args = getattr(step, "arguments", None)
            s_result = getattr(step, "result", None)
            s_content = getattr(step, "content", None)

        step_types.append(str(s_type))

        if s_type == "thought" and s_summary:
            for block in s_summary:
                b_type = block.get("type") if isinstance(block, dict) else getattr(block, "type", None)
                b_text = block.get("text") if isinstance(block, dict) else getattr(block, "text", None)
                if b_type == "text" and b_text:
                    thought_summaries.append(str(b_text).strip())

        elif s_type == "code_execution_call":
            code = None
            if isinstance(s_args, dict):
                code = s_args.get("code")
            elif s_args is not None:
                code = getattr(s_args, "code", None)
            if code:
                code_blocks.append(str(code).rstrip())

        elif s_type == "code_execution_result":
            out_text = None
            if isinstance(s_result, dict):
                out_text = s_result.get("output") or s_result.get("stdout") or json.dumps(s_result)
            elif s_result is not None:
                out_text = getattr(s_result, "output", None)
                if out_text is None:
                    out_text = str(s_result)
            if out_text:
                code_outputs.append(str(out_text).rstrip())

        elif s_type == "model_output" and s_content:
            for block in s_content:
                b_type = block.get("type") if isinstance(block, dict) else getattr(block, "type", None)
                b_text = block.get("text") if isinstance(block, dict) else getattr(block, "text", None)
                if b_type == "text" and b_text:
                    model_text_parts.append(str(b_text))

    output_text = getattr(interaction, "output_text", None) or ""
    if not output_text and model_text_parts:
        output_text = "\n".join(model_text_parts)

    return InteractionArtifacts(
        interaction_id=interaction_id,
        model_used=model_used,
        output_text=str(output_text).strip(),
        thought_summaries=thought_summaries,
        code_blocks=code_blocks,
        code_outputs=code_outputs,
        step_types=step_types,
        usage=_extract_usage_dict(interaction),
    )


def _create_interaction_with_retry(
    *,
    client: Any,
    stage: str,
    model: str,
    fallback_model: Optional[str],
    thinking_level: str,
    input_prompt: str,
    system_instruction: str,
    tools: Optional[List[Dict[str, Any]]] = None,
    response_format: Optional[Dict[str, Any]] = None,
    previous_interaction_id: Optional[str] = None,
    store: bool = True,
    thinking_summaries: Optional[str] = None,
    max_retries: Optional[int] = None,
    base_backoff: Optional[float] = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> Tuple[Any, str]:
    """Execute `client.interactions.create` with exponential backoff and model fallback.

    Strictly follows Gemini 4 Interactions API conventions:
    - Never passes deprecated `temperature`, `top_p`, `top_k`, or `thinking_budget`.
    - Passes `thinking_level` (and optional `thinking_summaries`) inside `generation_config`.
    - Retries transient 429/500/502/503/504 errors up to `API_MAX_RETRIES`.
    - Falls back to `FALLBACK_MODEL` if primary retries exhaust.
    """
    retries = config.API_MAX_RETRIES if max_retries is None else max_retries
    backoff_base = config.API_BASE_BACKOFF_SECONDS if base_backoff is None else base_backoff

    model_candidates: List[Tuple[str, str]] = [(model, thinking_level)]
    if fallback_model and fallback_model != model:
        fb_level = thinking_level if thinking_level in ("low", "medium", "high") else config.FALLBACK_THINKING_LEVEL
        model_candidates.append((fallback_model, fb_level))

    last_exc: Optional[Exception] = None

    for candidate_idx, (active_model, active_thinking) in enumerate(model_candidates):
        if candidate_idx > 0:
            logger.warning(
                "Stage '%s' falling back from primary model '%s' to '%s' after retries exhausted.",
                stage,
                model,
                active_model,
            )

        generation_config: Dict[str, Any] = {"thinking_level": active_thinking}
        if thinking_summaries:
            generation_config["thinking_summaries"] = thinking_summaries

        kwargs: Dict[str, Any] = {
            "model": active_model,
            "input": input_prompt,
            "system_instruction": system_instruction,
            "generation_config": generation_config,
            "store": store,
        }
        if tools:
            kwargs["tools"] = tools
        if response_format:
            kwargs["response_format"] = response_format
        if previous_interaction_id:
            kwargs["previous_interaction_id"] = previous_interaction_id

        log_cfg: Dict[str, Any] = {
            "generation_config": generation_config,
            "tools": tools or [],
            "has_response_format": bool(response_format),
            "store": store,
        }

        for attempt in range(1, retries + 1):
            start = time.perf_counter()
            try:
                interaction = client.interactions.create(**kwargs)
                duration_ms = (time.perf_counter() - start) * 1000
                artifacts = extract_interaction_artifacts(interaction, model_used=active_model)
                log_genai_interaction(
                    stage=stage,
                    model=active_model,
                    attempt=attempt,
                    request_config=log_cfg,
                    prompt_chars=len(input_prompt),
                    previous_interaction_id=previous_interaction_id,
                    interaction_id=artifacts.interaction_id,
                    duration_ms=duration_ms,
                    step_types=artifacts.step_types,
                    usage=artifacts.usage,
                    output_preview=artifacts.output_text,
                )
                return interaction, active_model
            except Exception as exc:
                duration_ms = (time.perf_counter() - start) * 1000
                last_exc = exc
                log_genai_interaction(
                    stage=stage,
                    model=active_model,
                    attempt=attempt,
                    request_config=log_cfg,
                    prompt_chars=len(input_prompt),
                    previous_interaction_id=previous_interaction_id,
                    duration_ms=duration_ms,
                    error=f"{type(exc).__name__}: {exc}",
                )
                if not _is_retryable_error(exc):
                    # Non-retryable client error (e.g. invalid API key / 400 schema error)
                    raise
                if attempt < retries:
                    delay = min(
                        config.API_MAX_BACKOFF_SECONDS,
                        backoff_base * (2 ** (attempt - 1)) + random.uniform(0.0, 0.35),
                    )
                    logger.warning(
                        "Retryable error in stage '%s' (model=%s, attempt %d/%d). Sleeping %.2fs.",
                        stage,
                        active_model,
                        attempt,
                        retries,
                        delay,
                    )
                    sleep_fn(delay)

    assert last_exc is not None
    raise last_exc


def _build_planner_prompt(workbook: ParsedWorkbook, pdf: ParsedPdf) -> str:
    """Assemble the Stage 1 forensic audit prompt from parsed Excel and PDF contexts."""
    thresholds_json = json.dumps(config.FORENSIC_THRESHOLDS, indent=2)
    return (
        "Perform a complete five-point forensic verification of the paired corporate "
        "filing packet below. Execute Python code via `code_execution` to compute "
        "every metric, YoY growth %, ratio, DSO, variance, and reconciliation.\n\n"
        f"FORENSIC THRESHOLDS (Pass / Watch / Red Flag):\n{thresholds_json}\n\n"
        "FIVE REQUIRED CHECKS:\n"
        "1. Cash Conversion (`cash_conversion`): Compare FY25->FY26 PAT YoY % vs Operating Cash Flow (OCF) YoY % and compute FY26 & FY25 OCF/PAT ratios. Flag paper profits.\n"
        "2. Receivables Divergence (`receivables_divergence`): Compare FY25->FY26 Trade Receivables YoY % vs Revenue YoY % and compute FY25 & FY26 DSO = (Trade Receivables / Revenue) * 365 and YoY DSO delta in days.\n"
        "3. Footnote-to-Table Reconciliation (`footnote_reconciliation`): Cross-check borrowings, Ind AS 116 lease liabilities, SPV guarantees, or contingent liabilities disclosed in PDF footnotes against Excel BalanceSheet debt cells. Compute reported debt, off-balance-sheet obligations, total adjusted debt, variance amount, and variance %.\n"
        "4. Related-Party Exposure (`related_party_exposure`): Extract all related-party sales/transactions disclosed in PDF footnotes and/or Excel Schedules, sum them in Python, and compute % of total FY26 revenue.\n"
        "5. Cross-Footing Audit (`cross_footing_audit`): Independently verify the deterministic cross-footing pre-audit findings below using Python, confirming exact Excel formula vs true sum and every omitted cell coordinate.\n\n"
        "OUTPUT EXPECTATIONS:\n"
        "- In Python stdout, print clear labeled sections for all 5 checks.\n"
        "- In your final text summary, list for each check: status (pass/watch/red_flag), headline metric, key metrics, exact Excel `Sheet!Cell` citations with values/formulas, and exact PDF `[Page N]` section headers with VERBATIM supporting quotes.\n"
        "- Also identify `company_name`, `fiscal_period`, and `currency_unit`.\n\n"
        "==================== EXCEL WORKBOOK DATA ====================\n"
        f"{workbook.prompt_context}\n\n"
        "==================== PDF REPORT DATA ====================\n"
        f"{pdf.prompt_context}\n"
    )


@log_function_call
def run_forensic_planner(workbook: ParsedWorkbook, pdf: ParsedPdf) -> Stage1Result:
    """Stage 1: Run Gemini 4 Neon planner with `code_execution` sandbox (`store=True`)."""
    client = _get_genai_client()
    prompt = _build_planner_prompt(workbook, pdf)
    interaction, model_used = _create_interaction_with_retry(
        client=client,
        stage="stage1_forensic_planner",
        model=config.PLANNER_MODEL,
        fallback_model=config.FALLBACK_MODEL,
        thinking_level=config.PLANNER_THINKING_LEVEL,
        input_prompt=prompt,
        system_instruction=_PLANNER_SYSTEM_INSTRUCTION,
        tools=[{"type": "code_execution"}],
        store=True,
        thinking_summaries="auto",
    )
    artifacts = extract_interaction_artifacts(interaction, model_used=model_used)
    return Stage1Result(
        interaction_id=artifacts.interaction_id,
        model_used=model_used,
        artifacts=artifacts,
    )


_FAST_NARRATOR_SYSTEM_INSTRUCTION = """You are AuditTrace AI's institutional financial narrative writer.
All financial metrics, ratios, verdicts, Python code/stdout, and citations were ALREADY computed deterministically in Python (`backend/checks.py`) and are LOCKED.
- Write concise, institutional-grade analyst prose referencing the exact locked figures.
- NEVER change, round differently, invent, or recalculate any number or verdict.
- If a check has status `needs_source`, explain honestly that the required disclosure is absent from the filing (never imply it is 0 or Pass).
- Output ONLY valid JSON matching the requested schema."""


@log_function_call
def run_fast_sample_narrator(
    sample_id: str,
    locked_payload: AuditReportPayload,
) -> Tuple[AuditReportPayload, str, str]:
    """Fast (<15s) narrative-only Gemini 4 Hydrogen call for built-in verified packets.

    Preserves every deterministically computed number, verdict, metric, Python
    code/stdout block, and citation untouched while storing the full filing
    context (`store=True`) so Stage 3 `/api/followup` can execute fresh Python
    math via `previous_interaction_id`.
    """
    client = _get_genai_client()
    context_summary = build_followup_context_summary(sample_id, locked_payload)

    prompt = (
        "Write crisp analyst summaries for the deterministically verified filing below. "
        "Keep every number, verdict, and citation faithful to the locked Python output.\n\n"
        f"{context_summary}\n"
    )

    interaction, model_used = _create_interaction_with_retry(
        client=client,
        stage="fast_sample_narrator",
        model=config.FORMATTER_MODEL,
        fallback_model=config.FALLBACK_MODEL,
        thinking_level=config.FORMATTER_THINKING_LEVEL,
        input_prompt=prompt,
        system_instruction=_FAST_NARRATOR_SYSTEM_INSTRUCTION,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": SampleNarrativePayload.model_json_schema(),
        },
        store=True,
    )
    artifacts = extract_interaction_artifacts(interaction, model_used=model_used)
    raw_json = artifacts.output_text.strip()
    if raw_json.startswith("```"):
        raw_json = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_json, flags=re.IGNORECASE).strip()

    narrative = SampleNarrativePayload.model_validate_json(raw_json)

    # Merge ONLY prose narrative fields onto a copy of the locked deterministic payload
    summary_by_check = {
        "cash_conversion": narrative.cash_conversion_summary,
        "receivables_divergence": narrative.receivables_divergence_summary,
        "footnote_reconciliation": narrative.footnote_reconciliation_summary,
        "related_party_exposure": narrative.related_party_exposure_summary,
        "cross_footing_audit": narrative.cross_footing_audit_summary,
    }
    enriched = locked_payload.model_copy(deep=True)
    if narrative.executive_headline.strip():
        enriched.executive_summary.headline = narrative.executive_headline.strip()
    if narrative.key_risks:
        enriched.executive_summary.key_risks = [k.strip() for k in narrative.key_risks if k.strip()][:4]
    for check in enriched.checks:
        note = summary_by_check.get(check.check_id, "").strip()
        if note:
            check.summary = note

    return enriched, artifacts.interaction_id, model_used


def _reconcile_deterministic_guarantees(
    payload: AuditReportPayload,
    cross_footing: CrossFootingAuditResult,
) -> AuditReportPayload:
    """Enforce deterministic cross-footing status and exact executive summary counts."""
    # Guarantee Check 5 reflects deterministic openpyxl cross-footing findings
    for check in payload.checks:
        if check.check_id == "cross_footing_audit":
            if not cross_footing.passed:
                check.status = "red_flag"
                first = cross_footing.discrepancies[0]
                if not check.proof.python_stdout:
                    check.proof.python_stdout = cross_footing.python_stdout
                if not check.proof.python_code:
                    check.proof.python_code = cross_footing.python_code
                existing_coords = {c.coordinate for c in check.proof.excel_citations}
                for cit in cross_footing.excel_citations:
                    if cit.coordinate not in existing_coords:
                        check.proof.excel_citations.append(cit)
                        existing_coords.add(cit.coordinate)
                if str(first.total_cell) not in check.headline_metric:
                    check.headline_metric = (
                        f"{first.coordinate} {first.variance:+.2f} variance"
                    )
            else:
                if check.status == "red_flag" and cross_footing.checked_totals > 0:
                    check.status = "pass"
                if not check.proof.python_stdout:
                    check.proof.python_stdout = cross_footing.python_stdout
                if not check.proof.python_code:
                    check.proof.python_code = cross_footing.python_code

    pass_count = sum(1 for c in payload.checks if c.status == "pass")
    watch_count = sum(1 for c in payload.checks if c.status == "watch")
    red_flag_count = sum(1 for c in payload.checks if c.status == "red_flag")
    needs_source_count = sum(1 for c in payload.checks if c.status == "needs_source")

    payload.executive_summary.pass_count = pass_count
    payload.executive_summary.watch_count = watch_count
    payload.executive_summary.red_flag_count = red_flag_count
    payload.executive_summary.needs_source_count = needs_source_count
    if red_flag_count > 0:
        payload.executive_summary.overall_verdict = "red_flag"
    elif watch_count > 0:
        payload.executive_summary.overall_verdict = "watch"
    elif needs_source_count > 0:
        payload.executive_summary.overall_verdict = "needs_source"
    else:
        payload.executive_summary.overall_verdict = "pass"

    return payload


@log_function_call
def run_scorecard_formatter(
    stage1: Stage1Result,
    workbook: ParsedWorkbook,
) -> Stage2Result:
    """Stage 2: Format verified Stage 1 outputs into strict `AuditReportPayload` JSON."""
    client = _get_genai_client()
    joined_code = "\n\n# --- next executed cell ---\n\n".join(stage1.artifacts.code_blocks)
    joined_stdout = "\n\n--- next stdout ---\n\n".join(stage1.artifacts.code_outputs)

    prompt = (
        "Convert the following VERIFIED forensic audit evidence into the exact JSON "
        "schema. Do not change any calculated number or verbatim quote.\n\n"
        f"SOURCE WORKBOOK: {workbook.filename}\n"
        "DETERMINISTIC CROSS-FOOTING PRE-AUDIT (authoritative for `cross_footing_audit`):\n"
        f"{workbook.cross_footing.python_stdout}\n\n"
        "EXECUTED PYTHON CODE (Stage 1 sandbox):\n"
        f"{joined_code or '(none recorded)'}\n\n"
        "PYTHON STDOUT (Stage 1 sandbox):\n"
        f"{joined_stdout or '(none recorded)'}\n\n"
        "STAGE 1 FORENSIC PLANNER REPORT & CITATIONS:\n"
        f"{stage1.artifacts.output_text}\n"
    )

    interaction, model_used = _create_interaction_with_retry(
        client=client,
        stage="stage2_scorecard_formatter",
        model=config.FORMATTER_MODEL,
        fallback_model=config.FALLBACK_MODEL,
        thinking_level=config.FORMATTER_THINKING_LEVEL,
        input_prompt=prompt,
        system_instruction=_FORMATTER_SYSTEM_INSTRUCTION,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": AuditReportPayload.model_json_schema(),
        },
        store=False,
    )
    artifacts = extract_interaction_artifacts(interaction, model_used=model_used)
    raw_json = artifacts.output_text.strip()
    if raw_json.startswith("```"):
        raw_json = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_json, flags=re.IGNORECASE).strip()

    payload = AuditReportPayload.model_validate_json(raw_json)
    payload = _reconcile_deterministic_guarantees(payload, workbook.cross_footing)

    return Stage2Result(model_used=model_used, payload=payload)


def _parse_followup_citations(
    raw_text: str,
) -> Tuple[str, List[ExcelCitation], List[PdfCitation]]:
    """Strip trailing fenced JSON citations block from follow-up prose and parse safely."""
    match = _CITATIONS_BLOCK_RE.search(raw_text)
    if not match:
        return raw_text.strip(), [], []

    clean_prose = raw_text[: match.start()].strip()
    excel_citations: List[ExcelCitation] = []
    pdf_citations: List[PdfCitation] = []

    try:
        parsed = json.loads(match.group(1))
        for item in parsed.get("excel_citations", []) or []:
            try:
                excel_citations.append(ExcelCitation.model_validate(item))
            except Exception:
                continue
        for item in parsed.get("pdf_citations", []) or []:
            try:
                pdf_citations.append(PdfCitation.model_validate(item))
            except Exception:
                continue
    except json.JSONDecodeError:
        logger.warning("Failed to parse trailing citations JSON block in follow-up output.")

    return clean_prose, excel_citations, pdf_citations


@log_function_call
def run_stateful_followup(
    previous_interaction_id: str,
    question: str,
) -> FollowUpResponse:
    """Stage 3: Execute a stateful follow-up drill-down using `previous_interaction_id`.

    Re-specifies `system_instruction`, `tools`, and `generation_config` because
    those settings are interaction-scoped in the Gemini Interactions API.
    """
    client = _get_genai_client()
    prompt = (
        f"ANALYST FOLLOW-UP QUESTION:\n{question}\n\n"
        "Remember: Run fresh deterministic Python code via `code_execution` to compute "
        "every figure before writing your concise institutional answer, and end with "
        "the fenced JSON citations block."
    )

    interaction, model_used = _create_interaction_with_retry(
        client=client,
        stage="stage3_stateful_followup",
        model=config.FOLLOWUP_MODEL,
        fallback_model=config.FALLBACK_MODEL,
        thinking_level=config.FOLLOWUP_THINKING_LEVEL,
        input_prompt=prompt,
        system_instruction=_FOLLOWUP_SYSTEM_INSTRUCTION,
        tools=[{"type": "code_execution"}],
        previous_interaction_id=previous_interaction_id,
        store=True,
        thinking_summaries="auto",
    )
    artifacts = extract_interaction_artifacts(interaction, model_used=model_used)
    answer_prose, excel_cits, pdf_cits = _parse_followup_citations(artifacts.output_text)

    return FollowUpResponse(
        interaction_id=artifacts.interaction_id or previous_interaction_id,
        previous_interaction_id=previous_interaction_id,
        question=question,
        answer=answer_prose or artifacts.output_text,
        model=model_used,
        python_code="\n\n# --- next executed cell ---\n\n".join(artifacts.code_blocks),
        python_stdout="\n\n--- next stdout ---\n\n".join(artifacts.code_outputs),
        thought_summary="\n".join(artifacts.thought_summaries),
        excel_citations=excel_cits,
        pdf_citations=pdf_cits,
        generated_at=datetime.now(timezone.utc).isoformat(),
    )
