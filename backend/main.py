"""FastAPI server for AuditTrace AI.

Exposes REST and Server-Sent Events (SSE) endpoints connecting the institutional
fintech React frontend to the deterministic Excel/PDF parsers and the three-stage
Google GenAI Interactions API forensic verification pipeline:

- `GET  /api/health`                           Health check & model config
- `GET  /api/samples`                          Built-in demo filing packets
- `GET  /api/samples/{sample_id}/{file_type}`  Download sample PDF or XLSX
- `POST /api/audit/stream`                     Live SSE forensic audit pipeline
- `POST /api/followup`                         Stateful `previous_interaction_id` drill-down
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncGenerator, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from backend import config
from backend.excel_parser import parse_excel_workbook
from backend.gemini_agent import (
    run_forensic_planner,
    run_scorecard_formatter,
    run_stateful_followup,
)
from backend.logger import log_function_call, logger
from backend.pdf_parser import parse_pdf_report
from backend.schemas import (
    AuditReport,
    AuditTraceStep,
    FollowUpRequest,
    FollowUpResponse,
    SamplePacketInfo,
    TraceStatus,
)

config.ensure_runtime_dirs()

app = FastAPI(
    title="AuditTrace AI API",
    description="Neuro-Symbolic Financial Filing Verification Agent powered by Gemini 4 Interactions API.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()


def _sse_event(event: str, payload: dict) -> str:
    """Format a single Server-Sent Events (SSE) frame."""
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False, default=str)}\n\n"


def _make_trace_step(
    *,
    step_id: str,
    stage: str,
    label: str,
    status: TraceStatus,
    detail: str,
    duration_ms: Optional[float] = None,
) -> AuditTraceStep:
    """Construct a timestamped AuditTraceStep for live SSE streaming."""
    return AuditTraceStep(
        step_id=step_id,
        stage=stage,
        label=label,
        status=status,
        detail=detail,
        timestamp=_utc_now_iso(),
        duration_ms=round(duration_ms, 1) if duration_ms is not None else None,
    )


def _safe_resolve_sample_path(sample_id: str, file_type: str) -> Path:
    """Resolve a built-in sample PDF or XLSX path safely against the registry."""
    meta = config.SAMPLE_PACKETS.get(sample_id)
    if not meta:
        raise HTTPException(status_code=404, detail=f"Unknown sample_id '{sample_id}'.")
    if file_type == "pdf":
        filename = meta["pdf_filename"]
    elif file_type == "xlsx":
        filename = meta["xlsx_filename"]
    else:
        raise HTTPException(status_code=400, detail="file_type must be 'pdf' or 'xlsx'.")
    path = (config.SAMPLES_DIR / filename).resolve()
    if path.parent != config.SAMPLES_DIR.resolve() or not path.exists():
        raise HTTPException(
            status_code=404,
            detail=(
                f"Sample file '{filename}' is missing. Run "
                "`python -m backend.scripts.generate_samples`."
            ),
        )
    return path


async def _persist_upload(upload: UploadFile, target_dir: Path, expected_ext: str) -> Path:
    """Validate extension/size and write an uploaded file to a temporary audit folder."""
    raw_name = Path(upload.filename or f"upload{expected_ext}").name
    if not raw_name.lower().endswith(expected_ext):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file '{raw_name}'. Expected a '{expected_ext}' file.",
        )
    content = await upload.read()
    if not content:
        raise HTTPException(status_code=400, detail=f"Uploaded file '{raw_name}' is empty.")
    if len(content) > config.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Uploaded file '{raw_name}' exceeds {config.MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)} MB limit.",
        )
    target_path = target_dir / raw_name
    target_path.write_bytes(content)
    return target_path


@app.get("/api/health")
@log_function_call
async def health_check() -> dict:
    """Return service health, active model config, and boolean API-key readiness."""
    return {
        "status": "ok",
        "service": "AuditTrace AI",
        "api_key_configured": config.has_gemini_api_key(),
        "models": {
            "planner": config.PLANNER_MODEL,
            "planner_thinking_level": config.PLANNER_THINKING_LEVEL,
            "formatter": config.FORMATTER_MODEL,
            "formatter_thinking_level": config.FORMATTER_THINKING_LEVEL,
            "followup": config.FOLLOWUP_MODEL,
            "fallback": config.FALLBACK_MODEL,
        },
        "timestamp": _utc_now_iso(),
    }


@app.get("/api/samples", response_model=List[SamplePacketInfo])
@log_function_call
async def list_samples() -> List[SamplePacketInfo]:
    """List built-in downloadable corporate filing packets for instant testing."""
    results: List[SamplePacketInfo] = []
    for sample_id, meta in config.SAMPLE_PACKETS.items():
        pdf_path = config.SAMPLES_DIR / meta["pdf_filename"]
        xlsx_path = config.SAMPLES_DIR / meta["xlsx_filename"]
        results.append(
            SamplePacketInfo(
                sample_id=sample_id,
                title=meta["title"],
                subtitle=meta["subtitle"],
                company_name=meta["company_name"],
                fiscal_period=meta["fiscal_period"],
                currency_unit=meta["currency_unit"],
                expected_profile=meta["expected_profile"],
                pdf_filename=meta["pdf_filename"],
                xlsx_filename=meta["xlsx_filename"],
                pdf_url=f"/api/samples/{sample_id}/pdf",
                xlsx_url=f"/api/samples/{sample_id}/xlsx",
                description=meta["description"],
                suggested_questions=list(meta.get("suggested_questions", [])),
                files_ready=pdf_path.exists() and xlsx_path.exists(),
            )
        )
    return results


@app.get("/api/samples/{sample_id}/{file_type}")
@log_function_call
async def download_sample_file(sample_id: str, file_type: str) -> FileResponse:
    """Serve a built-in sample PDF or Excel `.xlsx` filing document."""
    path = _safe_resolve_sample_path(sample_id, file_type)
    media_type = (
        "application/pdf"
        if file_type == "pdf"
        else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    return FileResponse(path=path, media_type=media_type, filename=path.name)


@app.post("/api/audit/stream")
async def stream_audit(
    sample_id: Optional[str] = Form(default=None),
    pdf_file: Optional[UploadFile] = File(default=None),
    xlsx_file: Optional[UploadFile] = File(default=None),
) -> StreamingResponse:
    """Run the end-to-end forensic verification pipeline and stream SSE telemetry.

    Accepts either `sample_id` (referencing a built-in packet) OR a paired upload
    of `pdf_file` (`.pdf`) and `xlsx_file` (`.xlsx`).
    """
    audit_id = f"aud_{uuid.uuid4().hex[:12]}"
    selected_sample = sample_id.strip() if sample_id and sample_id.strip() else None

    if selected_sample:
        pdf_path = _safe_resolve_sample_path(selected_sample, "pdf")
        xlsx_path = _safe_resolve_sample_path(selected_sample, "xlsx")
        source_pdf_name = pdf_path.name
        source_xlsx_name = xlsx_path.name
    elif pdf_file is not None and xlsx_file is not None:
        upload_dir = config.UPLOADS_DIR / audit_id
        upload_dir.mkdir(parents=True, exist_ok=True)
        pdf_path = await _persist_upload(pdf_file, upload_dir, ".pdf")
        xlsx_path = await _persist_upload(xlsx_file, upload_dir, ".xlsx")
        source_pdf_name = pdf_path.name
        source_xlsx_name = xlsx_path.name
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide either `sample_id` or both `pdf_file` (.pdf) and `xlsx_file` (.xlsx).",
        )

    logger.info(
        "AUDIT_STREAM_START audit_id=%s sample_id=%s pdf=%s xlsx=%s",
        audit_id,
        selected_sample,
        source_pdf_name,
        source_xlsx_name,
    )

    async def event_generator() -> AsyncGenerator[str, None]:
        trace_steps: List[AuditTraceStep] = []

        async def emit_step(step: AuditTraceStep) -> str:
            trace_steps.append(step)
            return _sse_event("trace", step.model_dump())

        try:
            # Step 1: Parse Excel workbook & deterministic cross-footing audit
            t0 = time.perf_counter()
            yield await emit_step(
                _make_trace_step(
                    step_id="parse_excel",
                    stage="ingestion",
                    label="Parsing Excel Cell Map & Cross-Footing",
                    status="running",
                    detail=f"Indexing cell coordinates and formulas in {source_xlsx_name}.",
                )
            )
            workbook = await asyncio.to_thread(parse_excel_workbook, xlsx_path)
            cf = workbook.cross_footing
            cf_summary = (
                f"Indexed {len(workbook.cell_index)} cells across {len(workbook.sheet_names)} sheets. "
                f"Checked {cf.checked_totals} subtotal/total cells; "
                f"{len(cf.discrepancies)} cross-footing discrepancy(ies) found."
            )
            yield await emit_step(
                _make_trace_step(
                    step_id="parse_excel_done",
                    stage="ingestion",
                    label="Excel Cell Map & Cross-Footing Ready",
                    status="warning" if cf.discrepancies else "completed",
                    detail=cf_summary,
                    duration_ms=(time.perf_counter() - t0) * 1000,
                )
            )

            # Step 2: Parse PDF report & index footnotes
            t1 = time.perf_counter()
            yield await emit_step(
                _make_trace_step(
                    step_id="parse_pdf",
                    stage="ingestion",
                    label="Indexing PDF Pages & Footnotes",
                    status="running",
                    detail=f"Extracting [Page N] markers and disclosure sections from {source_pdf_name}.",
                )
            )
            pdf = await asyncio.to_thread(parse_pdf_report, pdf_path)
            yield await emit_step(
                _make_trace_step(
                    step_id="parse_pdf_done",
                    stage="ingestion",
                    label="PDF Footnotes Indexed",
                    status="completed",
                    detail=(
                        f"Extracted {pdf.page_count} page(s) via {pdf.extractor_used}; "
                        f"indexed {len(pdf.disclosure_hits)} disclosure hit(s)."
                    ),
                    duration_ms=(time.perf_counter() - t1) * 1000,
                )
            )

            if not config.has_gemini_api_key():
                err_msg = (
                    "GEMINI_API_KEY is not configured. Copy .env.example to .env and add your "
                    "Gemini API key before running a live forensic audit."
                )
                yield await emit_step(
                    _make_trace_step(
                        step_id="api_key_missing",
                        stage="planning",
                        label="Gemini API Key Missing",
                        status="failed",
                        detail=err_msg,
                    )
                )
                yield _sse_event("error", {"code": "MISSING_API_KEY", "message": err_msg})
                return

            # Step 3: Stage 1 — Gemini 4 Neon planner + code_execution sandbox
            t2 = time.perf_counter()
            yield await emit_step(
                _make_trace_step(
                    step_id="stage1_planner",
                    stage="planning",
                    label=f"{config.PLANNER_MODEL} Planning & Python Execution",
                    status="running",
                    detail=(
                        f"Running high-thinking forensic plan ({config.PLANNER_THINKING_LEVEL}) "
                        "with sandboxed code_execution across all 5 checks."
                    ),
                )
            )
            stage1 = await asyncio.to_thread(run_forensic_planner, workbook, pdf)
            yield await emit_step(
                _make_trace_step(
                    step_id="stage1_planner_done",
                    stage="verification",
                    label="Python Sandbox Verification Completed",
                    status="completed",
                    detail=(
                        f"Model {stage1.model_used} executed "
                        f"{len(stage1.artifacts.code_blocks)} Python block(s) "
                        f"(interaction_id={stage1.interaction_id})."
                    ),
                    duration_ms=(time.perf_counter() - t2) * 1000,
                )
            )

            # Step 4: Stage 2 — Gemini 4 Hydrogen structured JSON synthesis
            t3 = time.perf_counter()
            yield await emit_step(
                _make_trace_step(
                    step_id="stage2_formatter",
                    stage="synthesis",
                    label=f"{config.FORMATTER_MODEL} Scorecard Synthesis",
                    status="running",
                    detail="Converting verified Python stdout and citations into strict AuditReport JSON.",
                )
            )
            stage2 = await asyncio.to_thread(run_scorecard_formatter, stage1, workbook)
            yield await emit_step(
                _make_trace_step(
                    step_id="stage2_formatter_done",
                    stage="synthesis",
                    label="Forensic Scorecard Ready",
                    status="completed",
                    detail=(
                        f"Validated 5 checks via {stage2.model_used}: "
                        f"{stage2.payload.executive_summary.pass_count} Pass · "
                        f"{stage2.payload.executive_summary.watch_count} Watch · "
                        f"{stage2.payload.executive_summary.red_flag_count} Red Flag."
                    ),
                    duration_ms=(time.perf_counter() - t3) * 1000,
                )
            )

            report = AuditReport(
                **stage2.payload.model_dump(),
                audit_id=audit_id,
                interaction_id=stage1.interaction_id,
                planner_model=stage1.model_used,
                formatter_model=stage2.model_used,
                source_pdf_name=source_pdf_name,
                source_xlsx_name=source_xlsx_name,
                sample_id=selected_sample,
                trace_steps=trace_steps,
                generated_at=_utc_now_iso(),
            )
            yield _sse_event("report", report.model_dump())
            yield _sse_event(
                "done",
                {"audit_id": audit_id, "interaction_id": stage1.interaction_id},
            )

        except Exception as exc:
            logger.exception("AUDIT_STREAM_ERROR audit_id=%s error=%s", audit_id, exc)
            yield await emit_step(
                _make_trace_step(
                    step_id="audit_failed",
                    stage="error",
                    label="Audit Execution Failed",
                    status="failed",
                    detail=f"{type(exc).__name__}: {exc}",
                )
            )
            yield _sse_event(
                "error",
                {"code": type(exc).__name__, "message": str(exc)},
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/followup", response_model=FollowUpResponse)
@log_function_call
async def followup_question(request: FollowUpRequest) -> FollowUpResponse:
    """Answer a stateful analyst/judge question anchored to `previous_interaction_id`."""
    if not config.has_gemini_api_key():
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not configured. Add it to .env before sending follow-ups.",
        )
    try:
        return await asyncio.to_thread(
            run_stateful_followup,
            request.interaction_id,
            request.question,
        )
    except Exception as exc:
        logger.exception("FOLLOWUP_ERROR interaction_id=%s error=%s", request.interaction_id, exc)
        raise HTTPException(status_code=502, detail=f"{type(exc).__name__}: {exc}") from exc


# Production SPA static-serving fallback for single-container Cloud Run deploys
_FRONTEND_DIST = config.REPO_ROOT / "frontend" / "dist"
if _FRONTEND_DIST.is_dir():
    _assets_dir = _FRONTEND_DIST / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str) -> FileResponse:
        """Serve built Vite SPA assets and index.html for non-API client routes."""
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        candidate = (_FRONTEND_DIST / full_path).resolve()
        if (
            full_path
            and _FRONTEND_DIST.resolve() in candidate.parents
            and candidate.is_file()
        ):
            return FileResponse(path=candidate)
        return FileResponse(path=_FRONTEND_DIST / "index.html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "backend.main:app",
        host=config.BACKEND_HOST,
        port=config.BACKEND_PORT,
        reload=True,
    )
