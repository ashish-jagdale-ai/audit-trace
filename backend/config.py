"""Centralized configuration for the AuditTrace AI backend.

Loads environment variables via python-dotenv and defines a single source of
truth for file paths, Gemini 4 model identifiers, thinking levels, retry and
fallback settings, forensic check thresholds, server ports, and built-in sample
corporate filing packet metadata.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List, Tuple

from dotenv import load_dotenv

# Paths
BACKEND_DIR: Path = Path(__file__).resolve().parent
REPO_ROOT: Path = BACKEND_DIR.parent
SAMPLES_DIR: Path = BACKEND_DIR / "samples"
UPLOADS_DIR: Path = REPO_ROOT / "uploads"

# Load root .env if present (never commit .env; see .env.example)
load_dotenv(dotenv_path=REPO_ROOT / ".env", override=False)


def _get_env_int(name: str, default: int) -> int:
    """Read an integer environment variable, falling back to default if unset or invalid."""
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


def _get_env_float(name: str, default: float) -> float:
    """Read a float environment variable, falling back to default if unset or invalid."""
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return float(raw.strip())
    except ValueError:
        return default


# Credentials (loaded strictly from environment; never hardcoded)
GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()

# Centralized Gemini 4 Model & Thinking Level Configuration
# Uses official google-genai Interactions API models (never deprecated models).
PLANNER_MODEL: str = os.getenv("PLANNER_MODEL", "gemini-4-neon").strip() or "gemini-4-neon"
PLANNER_THINKING_LEVEL: str = os.getenv("PLANNER_THINKING_LEVEL", "high").strip() or "high"

FORMATTER_MODEL: str = (
    os.getenv("FORMATTER_MODEL", "gemini-4-hydrogen").strip() or "gemini-4-hydrogen"
)
FORMATTER_THINKING_LEVEL: str = (
    os.getenv("FORMATTER_THINKING_LEVEL", "low").strip() or "low"
)

FOLLOWUP_MODEL: str = os.getenv("FOLLOWUP_MODEL", PLANNER_MODEL).strip() or PLANNER_MODEL
FOLLOWUP_THINKING_LEVEL: str = (
    os.getenv("FOLLOWUP_THINKING_LEVEL", "high").strip() or "high"
)

# Graceful fallback model if primary model retries exhaust (e.g., transient 503 outage)
FALLBACK_MODEL: str = os.getenv("FALLBACK_MODEL", "gemini-helium").strip() or "gemini-helium"
FALLBACK_THINKING_LEVEL: str = "high"

# Retry & Exponential Backoff Settings for GenAI Interactions API
API_MAX_RETRIES: int = _get_env_int("API_MAX_RETRIES", 4)
API_BASE_BACKOFF_SECONDS: float = _get_env_float("API_BASE_BACKOFF_SECONDS", 1.5)
API_MAX_BACKOFF_SECONDS: float = _get_env_float("API_MAX_BACKOFF_SECONDS", 20.0)
API_TIMEOUT_SECONDS: float = _get_env_float("API_TIMEOUT_SECONDS", 180.0)
RETRYABLE_STATUS_CODES: Tuple[int, ...] = (429, 500, 502, 503, 504)

# Server & CORS Settings
BACKEND_HOST: str = os.getenv("BACKEND_HOST", "0.0.0.0").strip() or "0.0.0.0"
BACKEND_PORT: int = _get_env_int("BACKEND_PORT", 8000)
_raw_cors = os.getenv(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
)
CORS_ORIGINS: List[str] = [origin.strip() for origin in _raw_cors.split(",") if origin.strip()]
MAX_UPLOAD_SIZE_BYTES: int = 25 * 1024 * 1024  # 25 MB per uploaded file

# Observability Logging Configuration
LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO").strip().upper() or "INFO"

# Forensic Verification Thresholds (shared by deterministic Python & LLM planner prompts)
FORENSIC_THRESHOLDS: Dict[str, Dict[str, float]] = {
    "cash_conversion": {
        "pass_min_ocf_pat_ratio": 0.85,
        "watch_min_ocf_pat_ratio": 0.65,
        "watch_yoy_gap_pct_pts": 15.0,
        "red_flag_yoy_gap_pct_pts": 25.0,
    },
    "receivables_divergence": {
        "pass_max_growth_gap_pct_pts": 10.0,
        "watch_max_growth_gap_pct_pts": 25.0,
        "pass_max_dso_delta_days": 8.0,
        "watch_max_dso_delta_days": 18.0,
    },
    "footnote_reconciliation": {
        "pass_max_variance_abs": 5.0,  # INR Crore
        "watch_max_variance_abs": 25.0,  # INR Crore
        "pass_max_variance_pct": 2.0,
        "watch_max_variance_pct": 10.0,
    },
    "related_party_exposure": {
        "pass_max_pct_of_revenue": 5.0,
        "watch_max_pct_of_revenue": 10.0,
    },
    "cross_footing_audit": {
        "tolerance": 0.01,  # INR Crore rounding tolerance
    },
}

# Built-in Demo Sample Packets Registry
SAMPLE_PACKETS: Dict[str, Dict[str, Any]] = {
    "apexnova_fy26": {
        "sample_id": "apexnova_fy26",
        "title": "ApexNova Industrials Ltd (FY26)",
        "subtitle": "Red-Flag Demo Case · 5 Intentional Verifiable Anomalies",
        "company_name": "ApexNova Industrials Ltd",
        "fiscal_period": "FY26 (vs FY25)",
        "currency_unit": "₹ Crore",
        "expected_profile": "anomalies",
        "pdf_filename": "apexnova_fy26_report.pdf",
        "xlsx_filename": "apexnova_fy26_financials.xlsx",
        "description": (
            "Manufacturing & EPC filing containing paper-profit cash divergence, "
            "receivables spike, ₹185 Cr off-balance-sheet obligations in Note 14, "
            "19.4% promoter related-party revenue concentration, and a faulty SUM "
            "range in Schedules!C11."
        ),
        "suggested_questions": [
            "Recalculate Debt-to-Equity including the off-balance-sheet lease and SPV obligations from Note 14.",
            "If Miscellaneous & Legal Expenses in Schedules!C10 are properly included, what is the revised Operating Profit and PAT?",
            "Estimate FY26 excess cash locked up in Trade Receivables if DSO had stayed flat at the FY25 level.",
        ],
    },
    "veritas_fy26": {
        "sample_id": "veritas_fy26",
        "title": "Veritas Precision Systems Ltd (FY26)",
        "subtitle": "Clean Control Case · Fully Reconciled Across All 5 Checks",
        "company_name": "Veritas Precision Systems Ltd",
        "fiscal_period": "FY26 (vs FY25)",
        "currency_unit": "₹ Crore",
        "expected_profile": "clean",
        "pdf_filename": "veritas_fy26_report.pdf",
        "xlsx_filename": "veritas_fy26_financials.xlsx",
        "description": (
            "Precision engineering filing where OCF tracks PAT, DSO improves, "
            "Note 14 leases match Balance Sheet debt, related-party sales stay "
            "at 1.9% of revenue, and all Excel subtotals foot exactly."
        ),
        "suggested_questions": [
            "Verify Veritas Precision's Free Cash Flow (OCF minus CapEx) and Free Cash Flow conversion ratio for FY25 and FY26.",
            "Confirm Debt-to-Equity and Net Debt-to-EBITDA using BalanceSheet and CashFlow coordinates.",
            "Stress-test FY26 PAT if related-party revenue of ₹38.3 Cr were excluded at a 12.4% net margin.",
        ],
    },
}


def get_gemini_api_key() -> str:
    """Return the active Gemini API key, re-reading os.environ in case tests patched it."""
    return os.getenv("GEMINI_API_KEY", GEMINI_API_KEY).strip()


def has_gemini_api_key() -> bool:
    """Return True when a non-placeholder Gemini API key is configured."""
    key = get_gemini_api_key()
    return bool(key and key != "your_key_here")


def ensure_runtime_dirs() -> None:
    """Ensure sample and runtime upload directories exist on disk."""
    SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
