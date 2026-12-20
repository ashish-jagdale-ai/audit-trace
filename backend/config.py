"""Centralized configuration for the AuditTrace AI backend.

Loads environment variables via python-dotenv and defines a single source of
truth for file paths, Gemini 4 model identifiers, thinking levels, retry and
fallback settings, calibrated forensic check thresholds, server ports, and
built-in sample corporate filing packet metadata (3 primary verified packets
plus 2 secondary extra demo packets).
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List, Tuple

from dotenv import load_dotenv

# Paths
BACKEND_DIR: Path = Path(__file__).resolve().parent
REPO_ROOT: Path = BACKEND_DIR.parent
DATA_DIR: Path = BACKEND_DIR / "data"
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


_PLACEHOLDER_KEYS = {
    "",
    "your_key_here",
    "your_gemini_api_key_here",
    "your_fallback_gemini_api_key_here",
}


def _clean_api_key(raw: str) -> str:
    """Strip whitespace and accidental surrounding quotes from an API key string."""
    return (raw or "").strip().strip('"').strip("'").strip()


def _is_valid_api_key(key: str) -> bool:
    """Return True when a cleaned API key is non-empty and not a placeholder."""
    return bool(key and key.lower() not in _PLACEHOLDER_KEYS)


# Credentials (loaded strictly from environment; never hardcoded)
GEMINI_API_KEY: str = _clean_api_key(os.getenv("GEMINI_API_KEY", ""))
GEMINI_API_KEY_FALLBACK: str = _clean_api_key(os.getenv("GEMINI_API_KEY_FALLBACK", ""))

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

# Calibrated Forensic Verification Thresholds (shared by backend/checks.py & LLM prompts)
FORENSIC_THRESHOLDS: Dict[str, Dict[str, float]] = {
    "cash_conversion": {
        "pass_min_ratio": 0.80,   # Pass >= 0.80x
        "watch_min_ratio": 0.50,  # Watch 0.50x to <0.80x; Red Flag < 0.50x
    },
    "receivables_divergence": {
        "pass_max_pts": 10.0,     # Pass <= +10.0 pts
        "watch_max_pts": 30.0,    # Watch > +10.0 to <= +30.0 pts; Red Flag > +30.0 pts
    },
    "footnote_reconciliation": {
        "pass_max_gap_pct": 1.00,   # Pass <= 1.00%
        "watch_max_gap_pct": 5.00,  # Watch > 1.00% to <= 5.00%; Red Flag > 5.00%
    },
    "related_party_exposure": {
        "pass_max_pct": 10.0,     # Pass <= 10.0%
        "watch_max_pct": 15.0,    # Watch > 10.0% to <= 15.0%; Red Flag > 15.0%
    },
    "cross_footing_audit": {
        "tolerance": 0.0,         # Pass == 0; Red Flag > 0 (float epsilon 1e-6 applied in code)
    },
}

# Built-in Demo Sample Packets Registry (3 primary first-class + 2 secondary)
SAMPLE_PACKETS: Dict[str, Dict[str, Any]] = {
    "infosys_9m_fy26": {
        "sample_id": "infosys_9m_fy26",
        "tier": "primary",
        "storage_dir": "data",
        "title": "Infosys 9M FY26",
        "subtitle": "Consolidated Ind AS, ₹ Cr — Real Clean",
        "company_name": "Infosys Limited",
        "fiscal_period": "9M FY26 (vs 9M FY25 / Dec-24)",
        "currency_unit": "₹ Crore",
        "expected_profile": "clean",
        "badge_summary": "5/5 Pass",
        "pdf_filename": "infosys_9m_fy26_report.pdf",
        "xlsx_filename": "infosys_9m_fy26_financials.xlsx",
        "description": (
            "Real consolidated Ind AS filing evidence packet: OCF/PAT 1.21x, "
            "receivables gap -0.03 pts, lease debt 0.00% variance, KMP related-party "
            "compensation 0.08% of revenue, and ₹0 Cr cross-footing gap."
        ),
        "suggested_questions": [
            "Compute Infosys 9M FY26 Free Cash Flow margin and compare receivables growth vs revenue growth.",
            "Verify Debt-to-Equity when Ind AS 116 lease liabilities of ₹8,796 Cr are treated as financial debt.",
            "Check how sensitive 9M FY26 PAT would be if operating cash conversion dropped to 0.85x.",
        ],
    },
    "reliance_h1_fy27": {
        "sample_id": "reliance_h1_fy27",
        "tier": "primary",
        "storage_dir": "data",
        "title": "Reliance H1 FY27",
        "subtitle": "Consolidated, ₹ Cr — Real Stress",
        "company_name": "Reliance Industries Limited",
        "fiscal_period": "H1 FY27 (vs H1 FY26 / Sep-25)",
        "currency_unit": "₹ Crore",
        "expected_profile": "stress",
        "badge_summary": "3 Pass · 2 Needs source",
        "pdf_filename": "reliance_h1_fy27_report.pdf",
        "xlsx_filename": "reliance_h1_fy27_financials.xlsx",
        "description": (
            "Real consolidated interim filing stress test: strong cash conversion (1.76x) "
            "and +5.63 pts receivables gap, exact Balance Sheet footing (₹22,75,033 Cr), "
            "and honest Needs source verdicts where quarterly debt/RPT footnotes are absent."
        ),
        "suggested_questions": [
            "Recalculate Reliance H1 FY27 Debt-to-Equity including Ind AS 116 lease liabilities from BalanceSheet and Note 7.",
            "Estimate excess cash tied up in Trade Receivables if receivables had grown at the same YoY% as revenue.",
            "Why are Debt Reconciliation and Related-Party Exposure marked Needs source instead of Pass or 0%?",
        ],
    },
    "sample_planted_error": {
        "sample_id": "sample_planted_error",
        "tier": "primary",
        "storage_dir": "data",
        "title": "Sample (Planted ₹250 Cr Error)",
        "subtitle": "Calibrated Forensic Test Case — Mixed Verdicts",
        "company_name": "Meridian Industrial Demo Ltd",
        "fiscal_period": "FY26 (vs FY25)",
        "currency_unit": "₹ Crore",
        "expected_profile": "anomalies",
        "badge_summary": "1 Pass · 3 Watch · 1 Red Flag",
        "pdf_filename": "sample_planted_error_report.pdf",
        "xlsx_filename": "sample_planted_error_financials.xlsx",
        "description": (
            "Controlled benchmark packet producing 1 Pass (6.0% RPT), 3 Watch "
            "(OCF/PAT 0.55x, receivables +26.0 pts, debt gap 1.042%), and "
            "1 Red Flag (planted ₹250 Cr Total Assets cross-footing gap)."
        ),
        "suggested_questions": [
            "Quantify the Balance Sheet impact of correcting the planted ₹250 Cr Total Assets cross-footing gap.",
            "Recalculate Debt-to-Equity using Footnote Debt of ₹2,425 Cr vs Balance Sheet Debt of ₹2,400 Cr.",
            "If OCF matched the 0.80x Pass threshold on PAT of ₹1,000 Cr, how much extra cash flow would be needed?",
        ],
    },
    "apexnova_fy26": {
        "sample_id": "apexnova_fy26",
        "tier": "secondary",
        "storage_dir": "samples",
        "title": "ApexNova Industrials Ltd (FY26)",
        "subtitle": "Extra Demo Case — Planted Anomalies",
        "company_name": "ApexNova Industrials Ltd",
        "fiscal_period": "FY26 (vs FY25)",
        "currency_unit": "₹ Crore",
        "expected_profile": "anomalies",
        "badge_summary": "1 Watch · 4 Red Flag",
        "pdf_filename": "apexnova_fy26_report.pdf",
        "xlsx_filename": "apexnova_fy26_financials.xlsx",
        "description": (
            "Secondary manufacturing & EPC filing with paper-profit cash divergence, "
            "receivables spike, ₹185 Cr off-balance-sheet obligations in Note 14, "
            "19.4% promoter related-party revenue, and faulty SUM range Schedules!C11."
        ),
        "suggested_questions": [
            "Recalculate Debt-to-Equity including the off-balance-sheet lease and SPV obligations from Note 14.",
            "If Miscellaneous & Legal Expenses in Schedules!C10 are properly included, what is the revised Operating Profit and PAT?",
            "Estimate FY26 excess cash locked up in Trade Receivables if DSO had stayed flat at the FY25 level.",
        ],
    },
    "veritas_fy26": {
        "sample_id": "veritas_fy26",
        "tier": "secondary",
        "storage_dir": "samples",
        "title": "Veritas Precision Systems Ltd (FY26)",
        "subtitle": "Extra Demo Case — Clean Control",
        "company_name": "Veritas Precision Systems Ltd",
        "fiscal_period": "FY26 (vs FY25)",
        "currency_unit": "₹ Crore",
        "expected_profile": "clean",
        "badge_summary": "5/5 Pass",
        "pdf_filename": "veritas_fy26_report.pdf",
        "xlsx_filename": "veritas_fy26_financials.xlsx",
        "description": (
            "Secondary precision engineering filing where OCF tracks PAT, DSO improves, "
            "Note 14 leases match Balance Sheet debt, related-party sales stay at 1.9% "
            "of revenue, and all Excel subtotals foot exactly."
        ),
        "suggested_questions": [
            "Verify Veritas Precision's Free Cash Flow (OCF minus CapEx) and Free Cash Flow conversion ratio for FY25 and FY26.",
            "Confirm Debt-to-Equity and Net Debt-to-EBITDA using BalanceSheet and CashFlow coordinates.",
            "Stress-test FY26 PAT if related-party revenue of ₹38.3 Cr were excluded at a 12.4% net margin.",
        ],
    },
}


def get_packet_dir(sample_id: str) -> Path:
    """Return the directory (`DATA_DIR` or `SAMPLES_DIR`) storing a registered packet."""
    meta = SAMPLE_PACKETS.get(sample_id)
    if meta and meta.get("storage_dir") == "data":
        return DATA_DIR
    return SAMPLES_DIR


def get_gemini_api_key() -> str:
    """Return the active primary Gemini API key, re-reading os.environ safely."""
    return _clean_api_key(os.getenv("GEMINI_API_KEY", GEMINI_API_KEY))


def get_gemini_api_key_fallback() -> str:
    """Return the optional backup Gemini API key, re-reading os.environ safely."""
    return _clean_api_key(os.getenv("GEMINI_API_KEY_FALLBACK", GEMINI_API_KEY_FALLBACK))


def has_gemini_api_key() -> bool:
    """Return True when either a primary or fallback Gemini API key is configured."""
    return _is_valid_api_key(get_gemini_api_key()) or _is_valid_api_key(
        get_gemini_api_key_fallback()
    )


def ensure_runtime_dirs() -> None:
    """Ensure data, sample, and runtime upload directories exist on disk."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
