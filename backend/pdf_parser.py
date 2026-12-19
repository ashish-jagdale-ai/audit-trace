"""Page-indexed PDF financial report extractor and disclosure indexer.

Extracts text page-by-page using pdfplumber (with pypdf fallback), preserves
explicit `[Page N]` markers for accurate citation grounding, and scans for key
forensic footnote sections (Debt & Leases, Related-Party Transactions,
Contingent Liabilities, and Working Capital / Cash Flow commentary).
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Pattern, Tuple, Union

import pdfplumber
from pypdf import PdfReader

from backend.logger import log_function_call, logger

_DISCLOSURE_PATTERNS: List[Tuple[str, Pattern[str]]] = [
    (
        "debt_and_leases",
        re.compile(
            r"\b(note\s+\d+[^\n]*(?:lease|debt|borrow|ind\s+as\s+116|off-balance-sheet)|"
            r"off-balance-sheet|lease\s+liabilit|spv\s+borrow|total\s+borrowings|"
            r"guarantee[d]?\s+facilit)\b",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "related_party",
        re.compile(
            r"\b(note\s+\d+[^\n]*related[- ]party|related[- ]party|"
            r"promoter\s+(?:entity|holdings|group)|key\s+management\s+personnel|"
            r"ind\s+as\s+24)\b",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "contingent_liabilities",
        re.compile(
            r"\b(contingent\s+liabilit|corporate\s+guarantee|bank\s+guarantee|"
            r"commitments\s+and\s+contingencies|disputed\s+tax|litigation)\b",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "working_capital_and_cashflow",
        re.compile(
            r"\b(trade\s+receivables|days\s+sales\s+outstanding|dso|"
            r"operating\s+cash\s+flow|cash\s+conversion|working\s+capital|"
            r"channel\s+inventory|extended\s+credit)\b",
            flags=re.IGNORECASE,
        ),
    ),
]

_NOTE_HEADING_RE = re.compile(
    r"^\s*(Note\s+\d+[\s:\-–—]+.{3,80}|Section\s+\d+[\s:\-–—]+.{3,80})",
    flags=re.IGNORECASE,
)

# Legacy Rupee glyph artifacts emitted by non-Unicode PDF fonts (e.g. ReportLab Helvetica)
_RUPEE_ARTIFACT_NUM_RE = re.compile(r"(?:(?<=^)|(?<=[\s(\[\"'–—\-]))n(?=\d[\d,]*(?:\.\d+)?\b)")
_RUPEE_ARTIFACT_UNIT_RE = re.compile(
    r"(?:(?<=^)|(?<=[\s(\[\"'–—\-]))n(?=\s+(?:\d[\d,]*(?:\.\d+)?\s+)?(?:Crore|Cr\.?|Lakh|Lakhs)\b)"
)
_BACKTICK_RUPEE_NUM_RE = re.compile(r"(?:(?<=^)|(?<=[\s(\[\"'–—\-]))`(?=\d[\d,]*(?:\.\d+)?\b)")


def normalize_currency_text(text: str) -> str:
    """Normalize extracted PDF text as UTF-8 NFC and repair legacy Rupee artifacts.

    Replaces garbled `'n'` / ``'`'`` glyphs appearing directly before numeric
    currency amounts or `'Crore'/'Cr'/'Lakh'` units with `'₹'` (U+20B9) without
    altering regular English words (e.g. `'in 2026'`, `'Note 14'`, `'on 31 March'`).
    """
    normalized = unicodedata.normalize("NFC", text)
    normalized = _RUPEE_ARTIFACT_NUM_RE.sub("₹", normalized)
    normalized = _RUPEE_ARTIFACT_UNIT_RE.sub("₹", normalized)
    normalized = _BACKTICK_RUPEE_NUM_RE.sub("₹", normalized)
    return normalized


@dataclass
class PdfPage:
    """Extracted text and metadata for a single PDF page."""

    page_number: int
    text: str


@dataclass
class DisclosureHit:
    """Matched footnote or disclosure excerpt anchored to a specific PDF page."""

    category: str
    page: int
    section: str
    excerpt: str


@dataclass
class ParsedPdf:
    """Complete page-indexed extraction result for an uploaded PDF filing."""

    filename: str
    page_count: int
    pages: List[PdfPage]
    disclosure_hits: List[DisclosureHit] = field(default_factory=list)
    prompt_context: str = ""
    extractor_used: str = "pdfplumber"


def _extract_pages_pdfplumber(path: Path) -> List[PdfPage]:
    """Extract per-page UTF-8 text using pdfplumber (preserves table-like line breaks)."""
    pages: List[PdfPage] = []
    with pdfplumber.open(path) as pdf:
        for idx, page in enumerate(pdf.pages, start=1):
            raw_text = page.extract_text(layout=False) or ""
            cleaned = normalize_currency_text(re.sub(r"[ \t]+\n", "\n", raw_text).strip())
            pages.append(PdfPage(page_number=idx, text=cleaned))
    return pages


def _extract_pages_pypdf(path: Path) -> List[PdfPage]:
    """Fallback per-page UTF-8 text extractor using pypdf."""
    reader = PdfReader(str(path))
    pages: List[PdfPage] = []
    for idx, page in enumerate(reader.pages, start=1):
        raw_text = page.extract_text() or ""
        cleaned = normalize_currency_text(re.sub(r"[ \t]+\n", "\n", raw_text).strip())
        pages.append(PdfPage(page_number=idx, text=cleaned))
    return pages


def _index_disclosures(pages: List[PdfPage]) -> List[DisclosureHit]:
    """Scan page-indexed text for forensic disclosure categories and Note headings."""
    hits: List[DisclosureHit] = []
    seen_keys: set[Tuple[str, int, str]] = set()

    for page in pages:
        lines = [ln.strip() for ln in page.text.splitlines() if ln.strip()]
        active_section = f"Page {page.page_number}"
        for idx, line in enumerate(lines):
            m_note = _NOTE_HEADING_RE.match(line)
            if m_note:
                active_section = m_note.group(1).strip()

            for category, pattern in _DISCLOSURE_PATTERNS:
                if pattern.search(line):
                    start = max(0, idx - 1)
                    end = min(len(lines), idx + 4)
                    excerpt = " ".join(lines[start:end])
                    if len(excerpt) > 420:
                        excerpt = excerpt[:417].rstrip() + "..."
                    dedupe_key = (category, page.page_number, excerpt[:80])
                    if dedupe_key not in seen_keys:
                        seen_keys.add(dedupe_key)
                        hits.append(
                            DisclosureHit(
                                category=category,
                                page=page.page_number,
                                section=active_section,
                                excerpt=excerpt,
                            )
                        )
    return hits


@log_function_call
def parse_pdf_report(file_path: Union[str, Path]) -> ParsedPdf:
    """Extract page-indexed text and forensic footnote hits from a PDF filing.

    Attempts pdfplumber first and gracefully falls back to pypdf if extraction
    raises an error or yields no text.
    """
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"PDF report not found: {path}")

    extractor_used = "pdfplumber"
    pages: List[PdfPage]
    try:
        pages = _extract_pages_pdfplumber(path)
        if not any(p.text for p in pages):
            raise ValueError("pdfplumber returned empty text across all pages.")
    except Exception as exc:
        logger.warning("pdfplumber failed on %s (%s); falling back to pypdf.", path.name, exc)
        extractor_used = "pypdf"
        pages = _extract_pages_pypdf(path)

    disclosure_hits = _index_disclosures(pages)

    context_parts: List[str] = [f"PDF REPORT: {path.name} ({len(pages)} pages)"]
    for page in pages:
        context_parts.append(f"\n[Page {page.page_number}]\n{page.text or '(no extractable text)'}")

    if disclosure_hits:
        grouped: Dict[str, List[DisclosureHit]] = {}
        for hit in disclosure_hits:
            grouped.setdefault(hit.category, []).append(hit)
        context_parts.append("\n--- INDEXED FOOTNOTE / DISCLOSURE HITS ---")
        for cat, items in grouped.items():
            context_parts.append(f"\nCategory: {cat}")
            for item in items[:6]:
                context_parts.append(f"  [Page {item.page} | {item.section}] {item.excerpt}")

    return ParsedPdf(
        filename=path.name,
        page_count=len(pages),
        pages=pages,
        disclosure_hits=disclosure_hits,
        prompt_context="\n".join(context_parts),
        extractor_used=extractor_used,
    )
